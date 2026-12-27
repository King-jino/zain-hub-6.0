'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';
type Task={code:string; title:string; description:string; metric:string; target:number; points:number; exp:number; active:boolean};
const blank:Task={code:'',title:'',description:'',metric:'lesson_read',target:1,points:10,exp:10,active:true};
const metrics:Record<string,string>={lesson_read:'فتح درس',homework:'واجب مقبول',purchase:'شراء من المتجر',chat_minutes:'دقائق الدردشة',
  login_streak:'سلسلة الدخول',donation:'تبرع',dubbing:'دبلجة مقبولة'};
export default function Page() {
  const toast=useToast();
  const [rows,setRows]=useState<Task[]>([]), [f,setF]=useState<Task>(blank);
  const load=useCallback(async()=>{ const {data,error}=await supabase().from('site_tasks').select('*').order('code');
    if(error) toast.err(error.message); else setRows(data || []); },[toast]);
  useEffect(()=>{void load();},[load]);
  async function save() {
    if (!/^[a-z0-9_]{2,40}$/.test(f.code) || !f.title.trim() || !f.description.trim()) return toast.err('أكمل العنوان والوصف ورمز المهمة');
    const {error}=await supabase().from('site_tasks').upsert(f);
    if(error) return toast.err(error.message);
    toast.ok('تم حفظ المهمة'); setF(blank); void load();
  }
  return <div className="stack"><h1><Localized text={"إدارة مهام الموقع"} /></h1><section className="card stack">
    <h2>{rows.some(r=>r.code===f.code)?'تعديل مهمة':<Localized text={"مهمة جديدة"} />}</h2>
    <label className="f"><span><Localized text={"الرمز الفريد بأحرف إنجليزية"} /></span><input className="input" dir="ltr" value={f.code} onChange={e=>setF({...f,code:e.target.value})} /></label>
    <label className="f"><span><Localized text={"العنوان"} /></span><input className="input" value={f.title} onChange={e=>setF({...f,title:e.target.value})} /></label>
    <label className="f"><span><Localized text={"الوصف"} /></span><textarea className="input" value={f.description} onChange={e=>setF({...f,description:e.target.value})} /></label>
    <label className="f"><span><Localized text={"النشاط"} /></span><select className="input" value={f.metric} onChange={e=>setF({...f,metric:e.target.value})}>
      {Object.entries(metrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    {(['target','points','exp'] as const).map(k=><label className="f" key={k}><span>{k==='target'?'الهدف':k==='points'?<Localized text={"النقاط"} />:'الخبرة'}</span>
      <input className="input" type="number" min={k==='target'?1:0} max={k==='target'?100000:10000} value={f[k]}
        onChange={e=>setF({...f,[k]:Math.max(k==='target'?1:0,Math.min(k==='target'?100000:10000,Math.floor(Number(e.target.value)||0)))})} /></label>)}
    <label><input type="checkbox" checked={f.active} onChange={e=>setF({...f,active:e.target.checked})} /> <Localized text={"مفعلة"} /></label>
    <button className="btn" onClick={save}><Localized text={"حفظ"} /></button><button className="btn ghost" onClick={()=>setF(blank)}><Localized text={"مهمة جديدة"} /></button>
  </section>{rows.map(r=><div className="list-row" key={r.code}><span className="grow">{r.title} · {r.active?<Localized text={"مفعلة"} />:'موقفة'}</span>
    <button className="btn sm ghost" onClick={()=>setF(r)}><Localized text={"تعديل"} /></button></div>)}</div>;
}
