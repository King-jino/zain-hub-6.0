'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from '@/components/Toast';
type Idea = { id:string; kind:string; title:string; body:string; profiles:{username:string}|null };
function Review({ item, done }: { item:Idea; done:()=>void }) {
  const toast = useToast();
  const [points,setPoints] = useState(0), [exp,setExp] = useState(0), [response,setResponse] = useState('');
  const [busy,setBusy] = useState(false);
  async function review(accept:boolean) {
    setBusy(true);
    try { await rpc('review_member_idea',{p_id:item.id,p_accept:accept,p_points:points,p_exp:exp,p_response:response || null});
      toast.ok('تمت المراجعة'); done(); }
    catch(e) { toast.err(e instanceof Error ? e.message : 'تعذرت المراجعة'); } finally { setBusy(false); }
  }
  return <div className="card stack"><b>{item.kind==='bug'?'🐛 خطأ':'💡 اقتراح'} · {item.title}</b>
    <small>@{item.profiles?.username}</small><p style={{whiteSpace:'pre-wrap'}}>{item.body}</p>
    <div className="row">{([['النقاط',points,setPoints],['الخبرة',exp,setExp]] as const).map(([label,value,set]) =>
      <label key={label} className="f"><span>{label}</span><input className="input" type="number" min={0} max={10000} value={value}
        onChange={e => set(Math.max(0,Math.min(10000,Math.floor(Number(e.target.value)||0))))} /></label>)}</div>
    <LocalizedTextarea className="input" placeholder="رد الإدارة" maxLength={1000} value={response} onChange={e => setResponse(e.target.value)} />
    <div className="row"><button className="btn ok" disabled={busy} onClick={() => review(true)}><Localized text={"قبول ومنح المكافأة"} /></button>
      <button className="btn danger" disabled={busy} onClick={() => review(false)}><Localized text={"رفض"} /></button></div>
  </div>;
}
export default function Page() {
  const toast = useToast();
  const [rows,setRows] = useState<Idea[] | null>(null);
  const load = useCallback(async () => {
    const {data,error} = await supabase().from('member_ideas').select('id,kind,title,body,profiles!member_ideas_user_id_fkey(username)')
      .eq('status','pending').order('created_at');
    if (error) toast.err(error.message); else setRows(data as unknown as Idea[]);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  return <div className="stack"><h1><Localized text={"مراجعة الاقتراحات والبلاغات"} /></h1>
    {rows?.length === 0 && <p><Localized text={"لا توجد إرسالات معلقة."} /></p>}{rows?.map(i => <Review key={i.id} item={i} done={load} />)}</div>;
}
