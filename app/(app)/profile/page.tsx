'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { FRAMES, fmtDate, rpc, uploadTo } from '@/lib/util';
import { ProfileShowcase, BACKGROUNDS } from '@/components/ProfileShowcase';
import { RareStyles } from '@/components/RareStyles';
import { DirectChatPrivacy } from '@/components/DirectChatControls';
import { CosmeticMarket } from '@/components/CosmeticMarket';
import { CosmeticAvatar } from '@/components/CosmeticVisuals';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Avatar } from '@/components/Avatar';
import { FollowList } from '@/components/FollowList';
import { Modal, Skeletons } from '@/components/Ui';
import Link from 'next/link';
import { SoundSettings } from '@/components/SoundSettings';
import { ProfileCoverSettings } from '@/components/ProfileCoverSettings';
import { ProfileVoiceSettings } from '@/components/ProfileVoice';

function Inner() {
  const { me, settings, refresh } = useMe();
  const toast = useToast();
  const [tab, setTab] = useState<'xp' | 'tasks'>('xp');
  const [tx, setTx] = useState<any[]>([]);
  const [done, setDone] = useState<any[]>([]);
  const [ach, setAch] = useState<{ all: any[]; mine: Set<string> }>({ all: [], mine: new Set() });
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [social, setSocial] = useState<{ followers: number; following: number; visits_total: number } | null>(null);
  const [visitors, setVisitors] = useState<any[]>([]);
  const [list, setList] = useState<'followers' | 'following' | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    const sb = supabase();
    const [{ data: t }, { data: d }, { data: a }, { data: ua }] = await Promise.all([
      sb.from('xp_transactions').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100),
      sb.from('site_task_claims').select('task_code,claimed_at,site_tasks(title,points)').eq('user_id', me.id).order('claimed_at', { ascending: false }),
      sb.from('achievements').select('*').eq('active', true),
      sb.from('user_achievements').select('code').eq('user_id', me.id),
    ]);
    rpc('get_public_profile', { p_username: me.username }).then((r: any) => r && setSocial(r)).catch(() => {});
    rpc<any[]>('get_my_visitors', { p_limit: 30 }).then(setVisitors).catch(() => {});
    setTx(t || []); setDone(d || []); setAch({ all: a || [], mine: new Set((ua || []).map((x: any) => x.code)) });
  }, [me]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (me) { setName(me.display_name || ''); setBio(me.bio || ''); } }, [me]);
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
  const titles = [...new Set([...ach.all.filter((a) => a.title && ach.mine.has(a.code)).map((a) => a.title as string), ...claims.flatMap((c) => (c.title ? [c.title] : [])), ...(me.equipped_title ? [me.equipped_title] : [])])];
  const frames = [...new Set(claims.flatMap((c) => (c.frame ? [c.frame] : [])))];
  return (
    <>
      <ProfileShowcase person={me} curve={settings.level_curve} onSettings={() => setSettingsOpen(true)} stats={[
{icon:'⭐',label:'الرصيد',value:me.xp_balance},
{icon:'👥',label:'المتابعون',value:social?.followers ?? 0,action:()=>setList('followers')},
{icon:'➕',label:'يتابع',value:social?.following ?? 0,action:()=>setList('following')},
{icon:'👁',label:'زيارات ملفي',value:Number(social?.visits_total ?? 0)}
      ]}>
      </ProfileShowcase>
      {list && <FollowList username={me.username} kind={list} meId={me.id} onClose={() => setList(null)} />}

      <details className="profile-fold"><summary><Localized text={"👀 زوّار ملفي"} /></summary><section className="stack">
        <p className="muted"><Localized text={"أنت وحدك ترى هذه القائمة (آخر 30 يوماً). إن فعّلت «زيارة خفية» فلن تظهر زياراتك للآخرين."} /></p>
        {visitors.length === 0 ? <p className="muted"><Localized text={"لا زوار بعد."} /></p> : visitors.map((v: any) => (
          <Link key={v.user_id} href={`/u/${v.username}`} className="list-row"><Avatar name={v.display_name || v.username} url={v.avatar_url} frame={v.equipped_frame} size={36} />
            <span className="grow"><b>{v.display_name || v.username}</b><br /><span className="muted">{fmtDate(v.last_at)} · {v.visits} زيارة</span></span>{!v.i_follow && <span className="badge blue"><Localized text={"لم تتابعه"} /></span>}</Link>))}
      </section></details>

      {settingsOpen && <Modal title="إعدادات البروفايل" onClose={() => setSettingsOpen(false)}>
        <details className="setting-group" open><summary><Localized text={"الملف الشخصي"} /></summary><div className="stack">
        <div className="row">
          <CosmeticAvatar name={me.display_name || me.username} url={me.avatar_url} frame={me.cosmetic_frame} legacyFrame={me.equipped_frame} size={64} />
          <label className="btn ghost" style={{ cursor: 'pointer' }}><Localized text={"تغيير الصورة"} />
            <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void avatar(file); }} />
          </label>
        </div>
        <div className="f"><span><Localized text={"الاسم المعروض"} /></span><div className="row"><LocalizedInput className="input grow" aria-label="الاسم المعروض" placeholder="الاسم المعروض" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn sm" onClick={saveName}><Localized text={"حفظ"} /></button></div></div>
        <label className="f"><span><Localized text={"الوصف الشخصي"} /></span><LocalizedTextarea className="input" rows={3} maxLength={160} placeholder="اكتب نبذة قصيرة عنك" value={bio} onChange={e=>setBio(e.target.value)} />
          <small className="muted">{bio.length} / 160</small></label>
        <button className="btn sm" onClick={async()=>{
          try { await rpc('save_profile_bio',{p_bio:bio}); await refresh(); toast.ok('تم حفظ الوصف'); }
          catch(e:any) { toast.err(e.message); }
        }}><Localized text={"حفظ الوصف"} /></button>
        <ProfileVoiceSettings userId={me.id} path={me.bio_audio_path} enabled={me.bio_audio_enabled} onSaved={refresh}/>
        </div></details>
        <details className="setting-group"><summary><Localized text={"المظهر والألقاب والشارات"} /></summary><div className="stack">
<ProfileCoverSettings userId={me.id} initialPath={me.profile_cover_path} initialBlur={me.profile_cover_blur} onSaved={refresh}/>
<label className="f"><span><Localized text={"خلفية البروفايل"} /></span><select className="input" value={me.profile_background || 'ocean'} onChange={async e=>{
try {await rpc('save_profile_showcase',{p_background:e.target.value,p_titles:me.display_titles || []});await refresh();} catch(er:any){toast.err(er.message);}
}}>{Object.entries(BACKGROUNDS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
<div className="stack"><h3><Localized text={"الألقاب الظاهرة (حتى 5)"} /></h3>{titles.map(t=>{
const selected=me.display_titles || [];const checked=selected.includes(t);
return <label key={t} className="row"><input type="checkbox" checked={checked} disabled={!checked && selected.length>=5} onChange={async()=>{
try {await rpc('save_profile_showcase',{p_background:me.profile_background || 'ocean',p_titles:checked?selected.filter(x=>x!==t):[...selected,t]});await refresh();}catch(er:any){toast.err(er.message);}
}} />{t}</label>
})}</div>
        <h3><Localized text={"إطار الصورة"} /></h3>
        {frames.length === 0 && !me.equipped_frame && <p className="muted"><Localized text={"تظهر الإطارات هنا عند الحصول عليها من جوائز المستويات."} /></p>}
        {frames.length > 0 && <div className="row">{frames.map((k) => <button key={k} className="btn sm ghost" onClick={async () => { try { await rpc('equip_item', { p_kind: 'frame', p_value: k }); refresh(); } catch (er: any) { toast.err(er.message); } }}><Localized text={"إطار"} /> {FRAMES[k] || k}</button>)}</div>}
        {me.equipped_frame && <div className="row"><span className="muted"><Localized text={"الإطار الحالي:"} /> {FRAMES[me.equipped_frame] || me.equipped_frame}</span><button className="btn sm ghost" onClick={async () => { await rpc('equip_item', { p_kind: 'frame', p_value: null }); refresh(); }}><Localized text={"إزالة"} /></button></div>}
        <CosmeticMarket mode="equip" />
        <RareStyles userId={me.id} level={me.level} equipped={me.rare_style} onEquipped={refresh} />
        </div></details>
        <details className="setting-group"><summary><Localized text={"الخصوصية"} /></summary><div className="stack">
          <DirectChatPrivacy />
          <label className="row"><input type="checkbox" checked={!!me.hide_visits} onChange={async e=>{
            const {error}=await supabase().from('profiles').update({hide_visits:e.target.checked}).eq('id',me.id);
            if(error) toast.err(error.message); else {await refresh(); toast.ok('تم حفظ الخصوصية');}
          }} /> <Localized text={"زيارة خفية"} /></label>
        </div></details>
        <details className="setting-group"><summary><Localized text={"أصوات التطبيق"} /></summary><SoundSettings /></details>
      </Modal>}

      <details className="profile-fold"><summary><Localized text={"🏅 الإنجازات"} /></summary><section className="stack">
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>
          {ach.all.map((a) => <div key={a.code} className={`card ach ${ach.mine.has(a.code) ? '' : 'locked'}`}><div className="ic">{a.icon}</div><b>{a.name}</b><p className="muted">{a.description}</p></div>)}
        </div></section></details>

      <details className="profile-fold"><summary><Localized text={"سجل النشاط والمهام"} /></summary><section className="stack">
        <div className="tabs"><button className={`tab ${tab === 'xp' ? 'on' : ''}`} onClick={() => setTab('xp')}><Localized text={"سجل النقاط"} /></button><button className={`tab ${tab === 'tasks' ? 'on' : ''}`} onClick={() => setTab('tasks')}><Localized text={"مهام الموقع المكتملة"} /></button></div>
        {tab === 'xp' ? (tx.length === 0 ? <p className="muted"><Localized text={"لا توجد معاملات بعد."} /></p> : tx.map((t) => (
          <div key={t.id} className="list-row"><div className="grow"><b>{t.reason || t.kind}</b><br /><span className="muted">{fmtDate(t.created_at)}</span></div><b style={{ color: t.amount > 0 ? 'var(--ok)' : 'var(--bad)' }} dir="ltr">{t.amount > 0 ? '+' : ''}{t.amount}</b></div>)))
          : (done.length === 0 ? <p className="muted"><Localized text={"لم تكمل أي مهمة بعد."} /></p> : done.map((d) => (
            <div key={d.task_code} className="list-row"><div className="grow"><b>{d.site_tasks?.title}</b><br /><span className="muted">{fmtDate(d.claimed_at)}</span></div><span className="xp">+{d.site_tasks?.points}</span></div>)))}
      </section></details>
    </>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
