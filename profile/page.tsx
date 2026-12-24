'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { FRAMES, TASK_TYPES, fmtDate, rpc, uploadTo } from '@/lib/util';
import { ProfileShowcase, BACKGROUNDS } from '@/components/ProfileShowcase';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Avatar } from '@/components/Avatar';
import { FollowList } from '@/components/FollowList';
import { Modal, Skeletons } from '@/components/Ui';
import Link from 'next/link';

function Inner() {
  const { me, settings, refresh } = useMe();
  const toast = useToast();
  const igFlag = useSearchParams().get('ig');
  const [tab, setTab] = useState<'xp' | 'tasks'>('xp');
  const [tx, setTx] = useState<any[]>([]);
  const [done, setDone] = useState<any[]>([]);
  const [ach, setAch] = useState<{ all: any[]; mine: Set<string> }>({ all: [], mine: new Set() });
  const [name, setName] = useState('');
  const [igUser, setIgUser] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [social, setSocial] = useState<{ followers: number; following: number; visits_total: number } | null>(null);
  const [visitors, setVisitors] = useState<any[]>([]);
  const [list, setList] = useState<'followers' | 'following' | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    const sb = supabase();
    const [{ data: t }, { data: d }, { data: a }, { data: ua }, { data: pr }] = await Promise.all([
      sb.from('xp_transactions').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100),
      sb.from('task_submissions').select('id,method,xp_awarded,completed_at,tasks(title,type)').eq('user_id', me.id).eq('status', 'completed').order('completed_at', { ascending: false }),
      sb.from('achievements').select('*').eq('active', true),
      sb.from('user_achievements').select('code').eq('user_id', me.id),
      sb.from('profile_private').select('ig_link_code').eq('user_id', me.id).maybeSingle(),
    ]);
    rpc('get_public_profile', { p_username: me.username }).then((r: any) => r && setSocial(r)).catch(() => {});
    rpc<any[]>('get_my_visitors', { p_limit: 30 }).then(setVisitors).catch(() => {});
    setTx(t || []); setDone(d || []); setAch({ all: a || [], mine: new Set((ua || []).map((x: any) => x.code)) });
    if (pr?.ig_link_code && !me.ig_verified) setCode(pr.ig_link_code);
  }, [me]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (me) { setName(me.display_name || ''); setIgUser(me.instagram_username || ''); } }, [me]);
  useEffect(() => {
    if (igFlag === 'linked') toast.ok('تم ربط حساب Instagram بنجاح'); else if (igFlag === 'taken') toast.err('هذا الحساب مرتبط بمستخدم آخر');
    else if (igFlag === 'failed') toast.err('تعذر الربط عبر Instagram'); else if (igFlag === 'oauth_unavailable') toast.err('الربط الرسمي غير مفعّل بعد، استخدم طريقة الرمز أدناه');
    if (igFlag) refresh();
  }, [igFlag]); // eslint-disable-line react-hooks/exhaustive-deps

  const [claims, setClaims] = useState<{ title: string | null; frame: string | null }[]>([]);
  useEffect(() => { if (me) supabase().from('level_claims').select('title,frame').eq('user_id', me.id).then(({ data }: { data: { title: string | null; frame: string | null }[] | null }) => setClaims(data || [])); }, [me?.id, me?.level]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me || !settings) return <Skeletons />;

  async function saveName() {
    const { error } = await supabase().from('profiles').update({ display_name: name.trim().slice(0, 40) || null }).eq('id', me!.id);
    error ? toast.err('تعذر الحفظ') : (toast.ok('تم الحفظ'), refresh());
  }
  async function avatar(f?: File) {
    if (!f) return;
    try {
      const up = await uploadTo('avatars', me!.id, f);
      const { error } = await supabase().from('profiles').update({ avatar_url: up.publicUrl }).eq('id', me!.id);
      if (error) throw error;
      toast.ok('تم تحديث الصورة'); refresh();
    } catch (e: any) { toast.err(e.message); }
  }
  async function requestLink() {
    setBusy(true);
    try { setCode(await rpc<string>('request_ig_link', { p_username: igUser })); refresh(); } catch (e: any) { toast.err(e.message); }
    setBusy(false);
  }
  async function verifyLink() {
    setBusy(true);
    try {
      const r = await rpc<{ verified: boolean }>('verify_ig_link');
      r.verified ? (toast.ok('تم تأكيد ملكية الحساب ✅'), setCode(null), refresh()) : toast.err('لم نعثر على تعليقك بعد. تأكد من كتابة الرمز كما هو ثم أعد المحاولة بعد لحظات.');
    } catch (e: any) { toast.err(e.message); }
    setBusy(false);
  }

  const titles = [...new Set([...ach.all.filter((a) => a.title && ach.mine.has(a.code)).map((a) => a.title as string), ...claims.flatMap((c) => (c.title ? [c.title] : [])), ...(me.equipped_title ? [me.equipped_title] : [])])];
  const frames = [...new Set(claims.flatMap((c) => (c.frame ? [c.frame] : [])))];
  return (
    <>
      <ProfileShowcase person={me} curve={settings.level_curve} stats={[
{icon:'⭐',label:'الرصيد',value:me.xp_balance},
{icon:'👥',label:'المتابعون',value:social?.followers ?? 0,action:()=>setList('followers')},
{icon:'➕',label:'يتابع',value:social?.following ?? 0,action:()=>setList('following')},
{icon:'👁',label:'زيارات ملفي',value:Number(social?.visits_total ?? 0)}
      ]}>
        <button className="btn ghost profile-settings-trigger" onClick={() => setSettingsOpen(true)} aria-haspopup="dialog">⚙ إعدادات البروفايل</button>
      </ProfileShowcase>
      {list && <FollowList username={me.username} kind={list} meId={me.id} onClose={() => setList(null)} />}

      <section className="card stack"><div className="row between"><h2>👀 زوّار ملفي</h2>
        <label className="row muted" style={{ cursor: 'pointer' }}><input type="checkbox" checked={!!(me as any).hide_visits} onChange={async (e) => { const { error } = await supabase().from('profiles').update({ hide_visits: e.target.checked }).eq('id', me.id); error ? toast.err('تعذر الحفظ') : (toast.ok(e.target.checked ? 'ستزور الملفات دون ترك أثر' : 'ستظهر زياراتك لأصحاب الملفات'), refresh()); }} /> زيارة خفية</label></div>
        <p className="muted">أنت وحدك ترى هذه القائمة (آخر 30 يوماً). إن فعّلت «زيارة خفية» فلن تظهر زياراتك للآخرين.</p>
        {visitors.length === 0 ? <p className="muted">لا زوار بعد.</p> : visitors.map((v: any) => (
          <Link key={v.user_id} href={`/u/${v.username}`} className="list-row"><Avatar name={v.display_name || v.username} url={v.avatar_url} frame={v.equipped_frame} size={36} />
            <span className="grow"><b>{v.display_name || v.username}</b><br /><span className="muted">{fmtDate(v.last_at)} · {v.visits} زيارة</span></span>{!v.i_follow && <span className="badge blue">لم تتابعه</span>}</Link>))}
      </section>

      {settingsOpen && <Modal title="إعدادات البروفايل" onClose={() => setSettingsOpen(false)}>
        <div className="row">
          <Avatar name={me.display_name || me.username} url={me.avatar_url} frame={me.equipped_frame} size={64} />
          <label className="btn ghost" style={{ cursor: 'pointer' }}>تغيير الصورة
            <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void avatar(file); }} />
          </label>
        </div>
        <div className="f"><span>الاسم المعروض</span><div className="row"><input className="input grow" aria-label="الاسم المعروض" placeholder="الاسم المعروض" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn sm" onClick={saveName}>حفظ</button></div></div>
<label className="f"><span>خلفية البروفايل</span><select className="input" value={me.profile_background || 'ocean'} onChange={async e=>{
try {await rpc('save_profile_showcase',{p_background:e.target.value,p_titles:me.display_titles || []});await refresh();} catch(er:any){toast.err(er.message);}
}}>{Object.entries(BACKGROUNDS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
<div className="stack"><h3>الألقاب الظاهرة (حتى 5)</h3>{titles.map(t=>{
const selected=me.display_titles || [];const checked=selected.includes(t);
return <label key={t} className="row"><input type="checkbox" checked={checked} disabled={!checked && selected.length>=5} onChange={async()=>{
try {await rpc('save_profile_showcase',{p_background:me.profile_background || 'ocean',p_titles:checked?selected.filter(x=>x!==t):[...selected,t]});await refresh();}catch(er:any){toast.err(er.message);}
}} />{t}</label>
})}</div>
        <h3>إطار الصورة</h3>
        {frames.length === 0 && !me.equipped_frame && <p className="muted">تظهر الإطارات هنا عند الحصول عليها من جوائز المستويات.</p>}
        {frames.length > 0 && <div className="row">{frames.map((k) => <button key={k} className="btn sm ghost" onClick={async () => { try { await rpc('equip_item', { p_kind: 'frame', p_value: k }); refresh(); } catch (er: any) { toast.err(er.message); } }}>إطار {FRAMES[k] || k}</button>)}</div>}
        {me.equipped_frame && <div className="row"><span className="muted">الإطار الحالي: {FRAMES[me.equipped_frame] || me.equipped_frame}</span><button className="btn sm ghost" onClick={async () => { await rpc('equip_item', { p_kind: 'frame', p_value: null }); refresh(); }}>إزالة</button></div>}
      </Modal>}

      <section className="card stack" id="instagram"><h2>📸 حساب Instagram</h2>
        {me.ig_verified ? <p>✅ مرتبط ومؤكَّد: <b dir="ltr">@{me.instagram_username}</b></p> : (
          <>
            <p className="muted">لا نطلب كلمة مرور Instagram أبداً. لإثبات ملكية حسابك: اكتب اسمه، ثم انسخ الرمز وضعه في تعليق على أي منشور في @zain7_va، ثم اضغط «تأكيد».</p>
            <div className="row"><input className="input grow" dir="ltr" placeholder="اسم المستخدم بدون @" value={igUser} onChange={(e) => setIgUser(e.target.value)} /><button className="btn sm" disabled={busy || !igUser.trim()} onClick={requestLink}>{code ? 'رمز جديد' : 'احصل على الرمز'}</button></div>
            {code && <div className="card stack"><div>الرمز: <b dir="ltr" style={{ fontSize: '1.3rem', letterSpacing: 2 }}>{code}</b></div><p className="muted">علّق به على منشور في @zain7_va من حساب <b dir="ltr">@{me.instagram_username}</b>. قد يستغرق ظهوره في النظام لحظات.</p><button className="btn ok" disabled={busy} onClick={verifyLink}>تأكيد الملكية</button></div>}
            <a className="btn ghost sm" href="/api/instagram/oauth/start" style={{ justifySelf: 'start' }}>الربط الرسمي عبر Instagram (عند التفعيل)</a>
          </>)}
      </section>

      <section className="stack"><h2>🏅 الإنجازات</h2>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>
          {ach.all.map((a) => <div key={a.code} className={`card ach ${ach.mine.has(a.code) ? '' : 'locked'}`}><div className="ic">{a.icon}</div><b>{a.name}</b><p className="muted">{a.description}</p></div>)}
        </div></section>

      <section className="stack">
        <div className="tabs"><button className={`tab ${tab === 'xp' ? 'on' : ''}`} onClick={() => setTab('xp')}>سجل النقاط</button><button className={`tab ${tab === 'tasks' ? 'on' : ''}`} onClick={() => setTab('tasks')}>المهام المكتملة</button></div>
        {tab === 'xp' ? (tx.length === 0 ? <p className="muted">لا توجد معاملات بعد.</p> : tx.map((t) => (
          <div key={t.id} className="list-row"><div className="grow"><b>{t.reason || t.kind}</b><br /><span className="muted">{fmtDate(t.created_at)}</span></div><b style={{ color: t.amount > 0 ? 'var(--ok)' : 'var(--bad)' }} dir="ltr">{t.amount > 0 ? '+' : ''}{t.amount}</b></div>)))
          : (done.length === 0 ? <p className="muted">لم تكمل أي مهمة بعد.</p> : done.map((d) => (
            <div key={d.id} className="list-row"><span>{TASK_TYPES[d.tasks?.type]?.icon}</span><div className="grow"><b>{d.tasks?.title}</b><br /><span className="muted">{d.completed_at && fmtDate(d.completed_at)} · {d.method === 'auto' ? 'تحقق تلقائي' : 'مراجعة إدارية'}</span></div><span className="xp">+{d.xp_awarded}</span></div>)))}
      </section>
    </>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
