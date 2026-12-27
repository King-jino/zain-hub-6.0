'use client';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
type Streak={days:number;broken:number;cost:number;milestones:number[]};
const goals=[3,7,15,30,60,90,180,365];
export function LoginStreak(){
 const {me,refresh}=useMe(),toast=useToast();
 const [state,setState]=useState<Streak|null>(null),[celebrate,setCelebrate]=useState(false),[details,setDetails]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{if(!me?.id)return;let live=true;
  void rpc<{claimed:boolean;streak:number;bonus?:number}>('claim_daily_login').then(async r=>{
   const s=await rpc<Streak>('login_streak_status');if(!live)return;setState(s);
   if(r.claimed){setCelebrate(true);if(r.bonus)toast.ok('جوائز سلسلة الدخول +'+r.bonus);void refresh();}
  }).catch(()=>{});return ()=>{live=false;};
 },[me?.id]);
 useEffect(()=>{if(!celebrate)return;const t=setTimeout(()=>setCelebrate(false),5500);return ()=>clearTimeout(t);},[celebrate]);
 async function repair(){setBusy(true);try{const s=await rpc<Streak>('repair_login_streak');setState(s);setDetails(false);setCelebrate(true);void refresh();toast.ok('تم إصلاح السلسلة');}catch(e:any){toast.err(e.message);}finally{setBusy(false);}}
 if(!me||!state)return null;
 const tier=state.days>=90?'royal':state.days>=30?'gold':state.days>=15?'pink':state.days>=7?'violet':'blue';
 return <>
  <button className={'streak-entry '+(state.broken?'broken':'')} onClick={()=>setDetails(true)}>
   <span>🔥 سلسلة الدخول</span><b>{state.days} يوم</b>{state.broken>0&&<small>⚠ تحتاج إصلاحاً</small>}
  </button>
  {celebrate&&<div className={'login-celebration '+tier} role="status"><b>✦ دخول يومي</b><strong>{state.days} يوم متتالٍ</strong><button onClick={()=>setCelebrate(false)} aria-label="إغلاق">✕</button></div>}
  {details&&<Modal title="سلسلة الدخول والجوائز" onClose={()=>setDetails(false)}>
   <p>سلسلتك الحالية {state.days} يوم.</p>
   {state.broken>0&&<div className="streak-warning"><b>⚠ انقطعت سلسلة من {state.broken} يوم</b><button className="btn" disabled={busy} onClick={()=>void repair()}>إصلاح مقابل {state.cost} نقطة</button></div>}
   {goals.map(n=><div className="list-row" key={n}><b>{n} يوم</b><span className="grow">{n*5} نقطة</span><small>{state.milestones.includes(n)?'✓ استلمت':'قيد التقدم'}</small></div>)}
  </Modal>}
 </>;
}
