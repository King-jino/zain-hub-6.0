'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { fmtDate, fmtDay, rpc } from '@/lib/util';
import { useToast } from '@/components/Toast';
import { Modal, Skeletons } from '@/components/Ui';
import { RareStyles } from '@/components/RareStyles';
import { BulkAwards } from '@/components/BulkAwards';

export default function Page() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'banned' | 'admin'>('all');
  const [rows, setRows] = useState<any[] | null>(null);
  const [adj, setAdj] = useState<any | null>(null);
  const [log, setLog] = useState<{ u: any; tx: any[]; subs: any[]; exp: any[] } | null>(null);
  const [delta, setDelta] = useState('10');
  const [reason, setReason] = useState('');
  const [grant, setGrant] = useState<any | null>(null);
  const [rareUser, setRareUser] = useState<any | null>(null);
  const [amount, setAmount] = useState('50');
  const [grantReason, setGrantReason] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);
  const [selected,setSelected]=useState<Set<string>>(new Set()), [allSelected,setAllSelected]=useState(false);
  const requestId = useRef('');

  const load = useCallback(async () => { setRows(await rpc('admin_list_users', { p_search: q || null, p_limit: 300 }).catch((e) => { toast.err(e.message); return []; })); }, [q, toast]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  async function ban(u: any) {
    const r = u.banned ? null : prompt('سبب الحظر؟');
    if (!u.banned && !r) return;
    try { await rpc('admin_set_ban', { p_user: u.id, p_banned: !u.banned, p_reason: r }); toast.ok(u.banned ? 'تم رفع الحظر' : 'تم الحظر'); load(); } catch (e: any) { toast.err(e.message); }
  }
  async function saveAdj() {
    try { await rpc('admin_adjust_xp', { p_user: adj.id, p_delta: parseInt(delta, 10), p_reason: reason }); toast.ok('تم تعديل النقاط'); setAdj(null); setReason(''); load(); } catch (e: any) { toast.err(e.message); }
  }
  function openGrant(u: any, deduct = false) {
    requestId.current = crypto.randomUUID();
    setAmount('50'); setGrantReason(''); setGrant({ ...u, deduct });
  }
  async function saveGrant() {
    const n = Number(amount);
    if (!grant || grantBusy || !Number.isSafeInteger(n) || n < 1 || n > 1000000 || !grantReason.trim()) return;
    setGrantBusy(true);
    try {
      const awarded = await rpc<number>(grant.deduct ? 'admin_remove_exp' : 'admin_grant_exp', { p_user: grant.id, p_amount: n, p_reason: grantReason.trim(), p_request: requestId.current });
      toast.ok(awarded > 0 ? `تم ${grant.deduct ? 'خصم' : 'منح'} ${awarded} EXP` : 'لم يتغير رصيد الخبرة');
      setGrant(null); load();
    } catch (e: any) { toast.err(e.message); }
    finally { setGrantBusy(false); }
  }
  async function activity(u: any) {
    const sb = supabase();
    const [{ data: tx }, { data: subs }, { data: exp }] = await Promise.all([
      sb.from('xp_transactions').select('*').eq('user_id', u.id).order('created_at', { ascending: false }).limit(40),
      sb.from('site_task_claims').select('claimed_at,site_tasks(title)').eq('user_id', u.id).order('claimed_at', { ascending: false }).limit(20),
      sb.from('exp_transactions').select('id,amount,kind,created_at').eq('user_id', u.id).order('created_at', { ascending: false }).limit(40),
    ]);
    setLog({ u, tx: tx || [], subs: subs || [], exp: exp || [] });
  }
  const shown = (rows || []).filter((u) => filter === 'all' || (filter === 'banned' && u.banned) || (filter === 'admin' && u.role === 'admin'));
  const visibleIds=shown.filter(u => !u.banned).map(u => u.id as string);
  function toggleVisible() {
    setAllSelected(false);
    setSelected(old => { const next=new Set(old); const remove=visibleIds.every(id => next.has(id)); visibleIds.forEach(id => remove?next.delete(id):next.add(id)); return next; });
  }
  function clearSelection() { setSelected(new Set()); setAllSelected(false); }
  return (
    <>
      <h1><Localized text={"👥 المستخدمون"} /></h1>
      <div className="row"><LocalizedInput className="input grow" placeholder="بحث بالاسم أو البريد" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value as any)}><option value="all"><Localized text={"الكل"} /></option><option value="banned"><Localized text={"المحظورون"} /></option><option value="admin"><Localized text={"المدراء"} /></option></select></div>
      <section className="adm-bulk"><label className="row"><input type="checkbox" checked={!allSelected && visibleIds.length>0 && visibleIds.every(id => selected.has(id))} onChange={toggleVisible} /> <Localized text={"تحديد الظاهرين"} /></label>
        <label className="row"><input type="checkbox" checked={allSelected} onChange={e => { setAllSelected(e.target.checked); setSelected(new Set()); }} /> <Localized text={"جميع أعضاء الموقع"} /></label>
        <BulkAwards ids={[...selected]} all={allSelected} clear={clearSelection} onDone={() => { void load(); }} />
        {(allSelected || selected.size>0) && <button className="btn ghost sm" onClick={clearSelection}><Localized text={"إلغاء التحديد"} /></button>}</section>
      {!rows ? <Skeletons /> : (
        <div className="table-wrap"><table><thead><tr><th><Localized text={"المستخدم"} /></th><th><Localized text={"البريد"} /></th><th><Localized text={"الرصيد"} /></th><th><Localized text={"الإجمالي"} /></th><th>م</th><th><Localized text={"الانضمام"} /></th><th /></tr></thead>
          <tbody>{shown.map((u) => (
            <tr key={u.id}><td><input type="checkbox" aria-label={'تحديد '+u.username} disabled={u.banned || allSelected}
              checked={!u.banned && (allSelected || selected.has(u.id))} onChange={e => { const checked=e.target.checked; setSelected(old => { const next=new Set(old); checked?next.add(u.id):next.delete(u.id); return next; }); }} />{' '}
              <Link href={`/u/${u.username}`}><b>{u.username}</b></Link> {u.role === 'admin' && <span className="badge blue"><Localized text={"مدير"} /></span>} {u.banned && <span className="badge bad"><Localized text={"محظور"} /></span>}</td>
              <td dir="ltr">{u.email}</td><td>{u.xp_balance}</td><td>{u.xp_lifetime}</td><td>{u.level}</td>
              <td className="row" style={{ flexWrap: 'nowrap' }}><button className="btn sm ghost" onClick={() => activity(u)}><Localized text={"النشاط"} /></button><button className="btn sm" onClick={() => setAdj(u)}><Localized text={"النقاط"} /></button>
                <button className="btn sm ok" disabled={u.banned} onClick={() => openGrant(u)}><Localized text={"منح EXP"} /></button>
                <button className="btn sm danger" onClick={() => openGrant(u, true)}><Localized text={"خصم EXP"} /></button>
                <button className="btn sm ghost" disabled={u.banned} onClick={() => setRareUser(u)}><Localized text={"التخصيصات النادرة"} /></button>
                {u.role !== 'admin' && <button className={`btn sm ${u.banned ? 'ok' : 'danger'}`} onClick={() => ban(u)}>{u.banned ? 'رفع الحظر' : 'حظر'}</button>}</td></tr>))}
          </tbody></table></div>)}
      {rareUser && <Modal title={`تخصيصات ${rareUser.username}`} onClose={() => setRareUser(null)}>
        <p className="muted"><Localized text={"مستوى العضو"} /> {rareUser.level} <Localized text={"· المنح والسحب متاحان للإدارة فقط."} /></p>
        <RareStyles userId={rareUser.id} level={rareUser.level} admin />
      </Modal>}
      {grant && <Modal title={grant.deduct ? `خصم خبرة من ${grant.username}` : `منح خبرة إلى ${grant.username}`} onClose={() => { if (!grantBusy) setGrant(null); }}>
        <p className="muted"><Localized text={"تُضاف الخبرة إلى مستوى العضو وتُمنح جوائز المستوى المستحقة تلقائياً."} /></p>
        <label className="f"><span><Localized text={"كمية EXP"} /></span><input className="input" type="number" min={1} max={1000000} step={1} value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label className="f"><span>{grant.deduct ? 'سبب الخصم' : <Localized text={"سبب المنح"} />}</span><textarea className="input" maxLength={500} value={grantReason} onChange={e => setGrantReason(e.target.value)} /></label>
        <button className={grant.deduct ? 'btn danger' : 'btn ok'} disabled={grantBusy || !grantReason.trim() || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > 1000000} onClick={saveGrant}>{grantBusy ? 'جارٍ التنفيذ…' : grant.deduct ? 'تأكيد خصم الخبرة' : 'تأكيد منح الخبرة'}</button>
      </Modal>}
      {adj && <Modal title={`تعديل نقاط ${adj.username}`} onClose={() => setAdj(null)}>
        <p className="muted"><Localized text={"الرصيد الحالي:"} /> {adj.xp_balance}. استخدم رقماً سالباً للخصم. السبب إلزامي ويُسجَّل.</p>
        <label className="f"><span><Localized text={"الكمية (+/-)"} /></span><input className="input" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></label>
        <label className="f"><span><Localized text={"السبب"} /></span><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn" disabled={!reason.trim() || !parseInt(delta, 10)} onClick={saveAdj}><Localized text={"حفظ"} /></button></Modal>}
      {log && <Modal title={`نشاط ${log.u.username}`} onClose={() => setLog(null)}>
        <h3><Localized text={"سجل الخبرة EXP"} /></h3>{log.exp.length === 0 ? <p className="muted"><Localized text={"لا توجد خبرة مسجلة."} /></p> : log.exp.map(t => <div key={t.id} className="row between"><span>{t.kind === 'admin_grant' ? 'منح إداري' : t.kind}<br /><span className="muted">{fmtDate(t.created_at)}</span></span><b>+{t.amount} EXP</b></div>)}
        <h3><Localized text={"آخر المعاملات"} /></h3>{log.tx.length === 0 ? <p className="muted"><Localized text={"لا شيء"} /></p> : log.tx.map((t) => <div key={t.id} className="row between"><span>{t.reason || t.kind}<br /><span className="muted">{fmtDate(t.created_at)}</span></span><b dir="ltr">{t.amount > 0 ? '+' : ''}{t.amount}</b></div>)}
        <h3><Localized text={"المهام"} /></h3>{log.subs.map((s: any, i) => <div key={i} className="row between"><span>{s.site_tasks?.title}</span><span className="badge"><Localized text={"مكتملة"} /></span></div>)}</Modal>}
    </>
  );
}
