'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

type Member={id:string;username:string;display_name:string|null;banned:boolean};
type Stats={pending:number;started:number;completed:number};
export function GuideTourAdmin(){
 const toast=useToast();
 const [mode,setMode]=useState<'selected'|'all'>('selected'),[query,setQuery]=useState('');
 const [members,setMembers]=useState<Member[]>([]),[selected,setSelected]=useState<Record<string,Member>>({});
 const [stats,setStats]=useState<Stats|null>(null),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false);
 const [searching,setSearching]=useState(false);
 async function loadStats(){try{setStats(await rpc<Stats>('admin_guide_tour_stats'));}catch{setStats(null);}}
 useEffect(()=>{void loadStats();},[]);
 useEffect(()=>{let live=true;
  if(mode!=='selected')return;
  const timer=setTimeout(()=>{setSearching(true);
   void rpc<Member[]>('admin_list_users',{p_search:query.trim()||null,p_limit:50})
    .then(rows=>{if(live)setMembers((rows||[]).filter(m=>!m.banned));})
    .catch(e=>{if(live)toast.err(e.message);}).finally(()=>{if(live)setSearching(false);});
  },250);
  return ()=>{live=false;clearTimeout(timer);};
 },[query,mode]);
 function toggle(m:Member){setConfirm(false);setSelected(old=>{const next={...old};if(next[m.id])delete next[m.id];else next[m.id]=m;return next;});}
 const ids=Object.keys(selected);
 async function launch(){
  setBusy(true);
  try{const n=await rpc<number>('admin_launch_guide_tour',{p_users:mode==='all'?null:ids});
   toast.ok('تمت إضافة الجولة لـ '+n+' عضو');setConfirm(false);setSelected({});await loadStats();
  }catch(e:any){toast.err(e.message||'تعذر تشغيل الجولة');}finally{setBusy(false);}
 }
 return <section className="card stack"><h2><Localized text={"تشغيل الجولة التعليمية"} /></h2>
  <p className="muted">تظهر الجولة مرة واحدة لكل عضو عند دخوله أو أثناء اتصاله. الأعضاء الذين بدأت لديهم الجولة سابقاً لا تعاد دعوتهم.</p>
  {stats&&<p><Localized text={"بانتظار العرض"} /> {stats.pending} <Localized text={"· بدأت"} /> {stats.started} <Localized text={"· اكتملت"} /> {stats.completed}</p>}
  <label className="f"><span><Localized text={"المستهدفون"} /></span><select className="input" value={mode} disabled={busy} onChange={e=>{setMode(e.target.value as 'selected'|'all');setConfirm(false);}}>
   <option value="selected"><Localized text={"أعضاء محددون"} /></option><option value="all"><Localized text={"جميع الأعضاء"} /></option></select></label>
  {mode==='selected'&&<>
   <LocalizedInput className="input" placeholder="ابحث باسم العضو أو البريد" value={query} onChange={e=>setQuery(e.target.value)}/>
   {searching&&<small><Localized text={"جارٍ البحث…"} /></small>}
   <div className="stack" style={{maxHeight:240,overflowY:'auto'}}>{members.map(m=><label className="row" key={m.id}>
    <input type="checkbox" checked={!!selected[m.id]} onChange={()=>toggle(m)}/> {m.display_name||m.username} · {m.username}</label>)}</div>
   <small><Localized text={"المحددون"} /> {ids.length}</small>
   <div className="row">{Object.values(selected).map(m=><button className="btn sm ghost" key={m.id} onClick={()=>toggle(m)}>{m.display_name||m.username} ✕</button>)}</div>
  </>}
  {!confirm?<button className="btn" disabled={busy||(mode==='selected'&&!ids.length)} onClick={()=>setConfirm(true)}><Localized text={"تشغيل الجولة"} /></button>:
   <div className="stack"><p>{mode==='all'?'تشغيل الجولة لجميع الأعضاء الحاليين؟':'تشغيل الجولة للأعضاء المحددين؟'}</p>
    <div className="row"><button className="btn" disabled={busy} onClick={()=>void launch()}><Localized text={"تأكيد التشغيل"} /></button>
    <button className="btn ghost" disabled={busy} onClick={()=>setConfirm(false)}><Localized text={"إلغاء"} /></button></div></div>}
 </section>;
}
