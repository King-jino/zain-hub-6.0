'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtDate, rpc } from '@/lib/util';
import { useToast } from '@/components/Toast';
import { Empty, Skeletons } from '@/components/Ui';
import { StickerAdmin } from '@/components/StickerAdmin';
import { ChatBubbleShop } from '@/components/ChatBubbleShop';

export default function Page() {
  const toast = useToast();
  const [rooms, setRooms] = useState<any[] | null>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [mutes, setMutes] = useState<any[]>([]);
  const [f, setF] = useState({ name: '', description: '', icon: '💬', slow: '3' });

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: r }, { data: rp }, { data: m }] = await Promise.all([
      sb.from('chat_rooms').select('*').order('sort').order('created_at'),
      sb.from('chat_reports').select('*, chat_messages(id,body,image_url,deleted,user_id,profiles(username)), reporter:profiles!chat_reports_reporter_id_fkey(username)').eq('resolved', false).order('created_at', { ascending: false }).limit(100),
      sb.from('chat_mutes').select('*, profiles!chat_mutes_user_id_fkey(username)').gt('until', new Date().toISOString()),
    ]);
    setRooms(r || []); setReports(rp || []); setMutes(m || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase().from('chat_rooms').insert({ name: f.name.trim(), description: f.description || null, icon: f.icon || '💬', slow_mode_seconds: Math.min(600, Math.max(0, parseInt(f.slow, 10) || 0)) });
    if (error) return toast.err(error.message);
    toast.ok('تمت إضافة الغرفة'); setF({ name: '', description: '', icon: '💬', slow: '3' }); load();
  }
  async function upd(id: string, patch: object) { const { error } = await supabase().from('chat_rooms').update(patch).eq('id', id); error ? toast.err(error.message) : load(); }
  async function delMsg(id: number) { try { await rpc('delete_message', { p_id: id }); toast.ok('تم حذف الرسالة'); load(); } catch (e: any) { toast.err(e.message); } }
  async function dismiss(id: number) { await supabase().from('chat_reports').update({ resolved: true }).eq('id', id); load(); }
  async function mute(uid: string, minutes: number) { try { await rpc('admin_mute_chat', { p_user: uid, p_minutes: minutes, p_reason: minutes > 0 ? prompt('السبب') : null }); toast.ok(minutes > 0 ? 'تم الكتم' : 'رُفع الكتم'); load(); } catch (e: any) { toast.err(e.message); } }

  return (
    <>
      <h1><Localized text={"💬 إدارة الشات"} /></h1>
      <StickerAdmin />
      <ChatBubbleShop admin />
      <section className="card stack"><h2><Localized text={"🚩 بلاغات بانتظار المراجعة"} /></h2>
        {reports.length === 0 ? <Empty icon="✅" title="لا توجد بلاغات" /> : reports.map((r) => (
          <div key={r.id} className="list-row" style={{ flexWrap: 'wrap' }}>
            <div className="grow"><b>{r.reported_username || r.chat_messages?.profiles?.username || 'عضو'}</b>: {r.reported_body || (r.chat_messages?.deleted ? 'محذوفة' : r.chat_messages?.body) || '📎 مرفق'}<br /><span className="muted"><Localized text={"بلاغ من"} /> {r.reporter?.username} · {r.reason || 'بدون سبب'} · {fmtDate(r.created_at)}</span>
              {r.reported_url && <a className="btn sm ghost" href={r.reported_url} target="_blank" rel="noopener noreferrer"><Localized text={"عرض المرفق المبلّغ عنه"} /></a>}</div>
            <div className="row">{r.chat_messages && !r.chat_messages.deleted && <button className="btn sm danger" onClick={() => delMsg(r.message_id)}><Localized text={"حذف الرسالة"} /></button>}
              {(r.reported_user || r.chat_messages?.user_id) && <button className="btn sm ghost" onClick={() => mute(r.reported_user || r.chat_messages.user_id, 60)}><Localized text={"كتم ساعة"} /></button>}<button className="btn sm ghost" onClick={() => dismiss(r.id)}><Localized text={"إغلاق البلاغ"} /></button></div></div>))}
      </section>

      <section className="card stack"><h2><Localized text={"🔇 المكتومون حالياً"} /></h2>
        {mutes.length === 0 ? <p className="muted"><Localized text={"لا أحد."} /></p> : mutes.map((m) => <div key={m.user_id} className="row between"><span>{m.profiles?.username} — حتى {fmtDate(m.until)} {m.reason && `(${m.reason})`}</span><button className="btn sm ok" onClick={() => mute(m.user_id, 0)}><Localized text={"رفع الكتم"} /></button></div>)}
      </section>

      <section className="card stack"><h2><Localized text={"الغرف"} /></h2>
        {!rooms ? <Skeletons n={1} /> : rooms.map((r) => (
          <div key={r.id} className="row">
            <span style={{ fontSize: '1.4rem' }}>{r.icon}</span><b className="grow">{r.name}</b>
            <label className="row muted"><Localized text={"مهلة"} /> <input className="input" style={{ width: 70 }} type="number" min={0} max={600} defaultValue={r.slow_mode_seconds} onBlur={(e) => upd(r.id, { slow_mode_seconds: Math.min(600, Math.max(0, parseInt(e.target.value, 10) || 0)) })} />ث</label>
            <button className={`btn sm ${r.active ? 'ghost' : 'ok'}`} onClick={() => upd(r.id, { active: !r.active })}>{r.active ? <Localized text={"إخفاء"} /> : <Localized text={"إظهار"} />}</button></div>))}
        <form className="row" onSubmit={add}><LocalizedInput className="input" style={{ width: 60 }} value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} aria-label="الأيقونة" />
          <LocalizedInput className="input grow" required minLength={2} maxLength={40} placeholder="اسم الغرفة" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <LocalizedInput className="input grow" placeholder="وصف (اختياري)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <button className="btn sm"><Localized text={"+ غرفة"} /></button></form>
      </section>
    </>
  );
}
