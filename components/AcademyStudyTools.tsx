'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { Modal } from './Ui';

export function LessonStudyNotes({userId,lessonId}:{userId:string;lessonId:string}){
 const key='zain-academy-note:'+userId+':'+lessonId;
 const posKey='zain-academy-position:'+userId+':'+lessonId;
 const [note,setNote]=useState(''),[position,setPosition]=useState<number|null>(null),[saved,setSaved]=useState('');
 useEffect(()=>{
  try {setNote(localStorage.getItem(key)||'');const p=localStorage.getItem(posKey);setPosition(p===null?null:Number(p));}catch{}
  setSaved('');
 },[key,posKey]);
 function saveNote(value:string){
  setNote(value);try{localStorage.setItem(key,value);setSaved('حُفظت على هذا الجهاز');}catch{setSaved('تعذر الحفظ على الجهاز');}
 }
 function savePosition(){
  const el=document.getElementById('lesson-'+lessonId);if(!el)return;
  const y=Math.max(0,-el.getBoundingClientRect().top);
  try{localStorage.setItem(posKey,String(y));setPosition(y);setSaved('حُفظ موضع القراءة');}catch{setSaved('تعذر حفظ الموضع');}
 }
 function resume(){
  const el=document.getElementById('lesson-'+lessonId);if(el&&position!==null)
   window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY+position,behavior:'smooth'});
 }
 return <section className="study-notes stack"><h3><Localized text={"ملاحظاتي على الدرس"} /></h3>
 <LocalizedTextarea className="input" rows={3} maxLength={4000} value={note} onChange={e=>saveNote(e.target.value)} placeholder="اكتب أفكارك وأسئلتك هنا"/>
 <div className="row"><button className="btn sm ghost" onClick={savePosition}><Localized text={"حفظ موضع القراءة"} /></button>
 {position!==null&&<button className="btn sm ghost" onClick={resume}><Localized text={"العودة للموضع المحفوظ"} /></button>}</div>
 <small role="status">{saved||'الملاحظات والموضع محفوظان على هذا الجهاز فقط.'}</small></section>;
}

export function TrackCertificate({track,name,complete,total}:{track:string;name:string;complete:number;total:number}){
 const [open,setOpen]=useState(false);
 if(!total||complete!==total)return null;
 return <><button className="btn sm ghost" onClick={()=>setOpen(true)}><Localized text={"عرض شهادة إكمال المسار"} /></button>
 {open&&<Modal title="شهادة إكمال المسار" onClose={()=>setOpen(false)}>
 <div className="academy-certificate"><small><Localized text={"ZAIN7 HUB · الأكاديمية"} /></small><h2><Localized text={"شهادة إكمال"} /></h2>
 <p><Localized text={"تُمنح إلى"} /></p><h3>{name}</h3><p>لإكمال جميع واجبات مسار</p><b>{track}</b>
 <p><Localized text={"الدروس المكتملة"} /> {complete} / {total}</p></div>
 <button className="btn" onClick={()=>window.print()}><Localized text={"طباعة الشهادة"} /></button></Modal>}</>;
}

type Card={id:string;question:string;answer:string;known:boolean};
export function LessonFlashcards({userId,lessonId}:{userId:string;lessonId:string}){
 const key='zain-academy-cards:'+userId+':'+lessonId;
 const [cards,setCards]=useState<Card[]>([]),[q,setQ]=useState(''),[a,setA]=useState(''),[flipped,setFlipped]=useState<string|null>(null);
 useEffect(()=>{try{setCards(JSON.parse(localStorage.getItem(key)||'[]'));}catch{setCards([]);}},[key]);
 function save(next:Card[]){setCards(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{}}
 function add(){if(!q.trim()||!a.trim()||cards.length>=50)return;
 save([...cards,{id:crypto.randomUUID(),question:q.trim(),answer:a.trim(),known:false}]);setQ('');setA('');}
 return <details className="study-notes"><summary><Localized text={"بطاقات المراجعة الشخصية ·"} /> {cards.filter(c=>c.known).length}/{cards.length}</summary>
 <div className="stack">
 {cards.map(c=><div key={c.id} className="card stack"><button className="btn ghost" onClick={()=>setFlipped(flipped===c.id?null:c.id)}>{flipped===c.id?c.answer:c.question}</button>
 <div className="row"><button className="btn sm ghost" onClick={()=>save(cards.map(x=>x.id===c.id?{...x,known:!x.known}:x))}>{c.known?'تمت المراجعة ✓':'علّمها كمراجعة'}</button>
 <button className="btn sm ghost" onClick={()=>save(cards.filter(x=>x.id!==c.id))}><Localized text={"حذف"} /></button></div></div>)}
 <LocalizedInput className="input" placeholder="السؤال" maxLength={300} value={q} onChange={e=>setQ(e.target.value)}/>
 <LocalizedInput className="input" placeholder="الإجابة" maxLength={600} value={a} onChange={e=>setA(e.target.value)}/>
 <button className="btn sm" disabled={!q.trim()||!a.trim()||cards.length>=50} onClick={add}><Localized text={"إضافة بطاقة"} /></button>
 <small><Localized text={"بطاقات شخصية على هذا الجهاز."} /></small></div></details>;
}
