'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fmtDate, rpc } from '@/lib/util';
import { useToast } from './Toast';
import { Modal } from './Ui';
type Kind='lesson'|'contest'|'community';
type EventItem={id:string;title:string;description:string;kind:Kind;starts_at:string;ends_at:string|null;destination:string;source?:string};
const labels:Record<Kind,string>={lesson:'تعليم',contest:'مسابقة',community:'مجتمع'};
const destinations:Record<string,string>={'/':'الرئيسية','/academy':'الأكاديمية','/challenge':'التحديات','/chat':'الدردشة','/dubbing':'الدبلجة'};
const localDay=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const localInput=(s:string|null)=>{if(!s)return '';const d=new Date(s);return localDay(d)+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
const blank=()=>({id:'',title:'',description:'',kind:'community' as Kind,starts_at:'',ends_at:'',destination:'/'});
export function CommunityCalendar({admin=false}:{admin?:boolean}) {
  const toast=useToast();
  const [events,setEvents]=useState<EventItem[]|null>(null),[error,setError]=useState('');
  const [month,setMonth]=useState(()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),1);});
  const [selected,setSelected]=useState(''),[form,setForm]=useState<ReturnType<typeof blank>|null>(null);
  const [busy,setBusy]=useState(false);
  function load(){setError('');void rpc<EventItem[]>('list_community_events').then(setEvents).catch(e=>setError(e.message));}
  useEffect(()=>{load();},[]);
  const first=(month.getDay()+6)%7, count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  const dayKey=(n:number)=>localDay(new Date(month.getFullYear(),month.getMonth(),n));
  const monthKey=localDay(month).slice(0,7);
  const days=new Set((events||[]).map(e=>localDay(new Date(e.starts_at))));
  const shown=(events||[]).filter(e=>{const key=localDay(new Date(e.starts_at));return selected?key===selected:key.startsWith(monthKey);});
  function move(n:number){setMonth(new Date(month.getFullYear(),month.getMonth()+n,1));setSelected('');}
  async function save(e:React.FormEvent){
    e.preventDefault();if(!form||busy)return;
    if(form.ends_at && new Date(form.ends_at)<new Date(form.starts_at)) {toast.err('وقت النهاية يسبق البداية');return;}
    setBusy(true);
    try {await rpc('save_community_event',{p_id:form.id||null,p_title:form.title,p_description:form.description,p_kind:form.kind,
      p_starts:new Date(form.starts_at).toISOString(),p_ends:form.ends_at?new Date(form.ends_at).toISOString():null,p_destination:form.destination});
      setForm(null);load();toast.ok('تم حفظ الفعالية');} catch(e:any){toast.err(e.message);} finally{setBusy(false);}
  }
  async function remove(id:string){if(!confirm('حذف الفعالية من التقويم؟'))return;try{await rpc('remove_community_event',{p_id:id});load();toast.ok('تم حذف الفعالية');}catch(e:any){toast.err(e.message);}}
  return <section className="v6-page stack">
    <div className="row between"><div><h1><Localized text={"تقويم المجتمع"} /></h1><p className="muted"><Localized text={"مواعيد الدروس والمسابقات والفعاليات."} /></p></div>
      {admin&&<button className="btn" onClick={()=>setForm(blank())}><Localized text={"إضافة فعالية"} /></button>}</div>
    <div className="card stack"><div className="row between"><LocalizedButton className="btn sm ghost" onClick={()=>move(-1)} aria-label="الشهر السابق">›</LocalizedButton>
      <b>{new Intl.DateTimeFormat('ar',{month:'long',year:'numeric'}).format(month)}</b>
      <LocalizedButton className="btn sm ghost" onClick={()=>move(1)} aria-label="الشهر التالي">‹</LocalizedButton></div>
      <div className="v6-calendar">{['ن','ث','ر','خ','ج','س','ح'].map((d,i)=><small key={'w'+i}>{d}</small>)}
        {Array.from({length:first},(_,i)=><span key={'b'+i}/>)}
        {Array.from({length:count},(_,i)=>{const key=dayKey(i+1);return <button key={key} className={selected===key?'selected':''}
          onClick={()=>setSelected(selected===key?'':key)} aria-label={key}>{i+1}{days.has(key)&&<i/>}</button>;})}</div>
      {selected&&<button className="btn sm ghost" onClick={()=>setSelected('')}><Localized text={"عرض الشهر كله"} /></button>}
    </div>
    {error?<p role="alert">{error}</p>:events===null?<p><Localized text={"جارٍ التحميل…"} /></p>:shown.length===0?<p className="muted"><Localized text={"لا توجد فعاليات في هذه الفترة."} /></p>:
      shown.map(e=><article className="card stack" key={e.id}><div className="row between"><span className="badge blue">{labels[e.kind]}</span>
        <small className="muted">{fmtDate(e.starts_at)}</small></div><h2>{e.title}</h2>{e.description&&<p>{e.description}</p>}
        {e.ends_at&&<small className="muted"><Localized text={"ينتهي"} /> {fmtDate(e.ends_at)}</small>}
        <div className="row"><Link className="btn sm" href={e.destination}><Localized text={"فتح القسم"} /></Link>
          {admin&&e.source!=='challenge'&&<><button className="btn sm ghost" onClick={()=>setForm({...e,starts_at:localInput(e.starts_at),ends_at:localInput(e.ends_at)})}><Localized text={"تعديل"} /></button>
            <button className="btn sm ghost" onClick={()=>void remove(e.id)}><Localized text={"حذف"} /></button></>}</div></article>)}
    {form&&<Modal title={form.id?'تعديل الفعالية':'فعالية جديدة'} onClose={()=>setForm(null)}><form className="stack" onSubmit={save}>
      <label className="f"><Localized text={"العنوان"} /><input className="input" required minLength={2} maxLength={100} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
      <label className="f"><Localized text={"الوصف"} /><textarea className="input" maxLength={1000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
      <label className="f"><Localized text={"النوع"} /><select className="input" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as Kind})}>
        {Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label className="f"><Localized text={"البداية"} /><input className="input" type="datetime-local" required value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label>
      <label className="f"><Localized text={"النهاية اختياري"} /><input className="input" type="datetime-local" value={form.ends_at} onChange={e=>setForm({...form,ends_at:e.target.value})}/></label>
      <label className="f"><Localized text={"القسم"} /><select className="input" value={form.destination} onChange={e=>setForm({...form,destination:e.target.value})}>
        {Object.entries(destinations).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <button className="btn" disabled={busy}><Localized text={"حفظ"} /></button></form></Modal>}
  </section>;
}
