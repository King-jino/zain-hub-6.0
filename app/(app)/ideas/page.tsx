'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from '@/components/Toast';
type Idea = { id:string; kind:string; title:string; body:string; status:string; response:string|null; reward_points:number; reward_exp:number };
export default function Page() {
  const toast = useToast();
  const [kind,setKind] = useState<'bug'|'suggestion'>('suggestion');
  const [title,setTitle] = useState(''), [body,setBody] = useState('');
  const [rows,setRows] = useState<Idea[] | null>(null), [busy,setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data,error } = await supabase().from('member_ideas').select('*').order('created_at',{ascending:false});
    if (error) toast.err(error.message); else setRows(data as Idea[]);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  async function send() {
    setBusy(true);
    try { await rpc('submit_member_idea',{p_kind:kind,p_title:title,p_body:body}); setTitle(''); setBody(''); toast.ok('أُرسل للمراجعة'); await load(); }
    catch(e) { toast.err(e instanceof Error ? e.message : 'تعذر الإرسال'); } finally { setBusy(false); }
  }
  return <div className="stack"><h1><Localized text={"💡 الاقتراحات ومكتشف الأخطاء"} /></h1>
    <form className="card stack" onSubmit={e => { e.preventDefault(); void send(); }}>
      <label className="f"><span><Localized text={"النوع"} /></span><select className="input" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
        <option value="suggestion"><Localized text={"اقتراح تحسين"} /></option><option value="bug"><Localized text={"بلاغ عن خطأ"} /></option></select></label>
      <label className="f"><span><Localized text={"العنوان"} /></span><input className="input" required minLength={3} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className="f"><span><Localized text={"التفاصيل وخطوات إعادة الخطأ إن وجدت"} /></span><textarea className="input" required minLength={10} maxLength={4000} rows={5} value={body} onChange={e => setBody(e.target.value)} /></label>
      <button className="btn" disabled={busy}><Localized text={"إرسال للإدارة"} /></button>
    </form>
    <h2><Localized text={"إرسالاتي"} /></h2>
    {rows?.map(r => <div className="card stack" key={r.id}><b>{r.title}</b><p>{r.body}</p>
      <span className="badge">{r.status==='pending'?<Localized text={"بانتظار المراجعة"} />:r.status==='accepted'?'مقبول':'مرفوض'}</span>
      {r.response && <p>{r.response}</p>}{r.status==='accepted' && <p className="xp">⭐ {r.reward_points} · EXP {r.reward_exp}</p>}</div>)}
  </div>;
}
