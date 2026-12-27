'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rpc } from '@/lib/util';
import { useI18n } from '@/lib/i18n';
import { Localized } from './LanguageSwitch';
import { LocalizedButton } from './LocalizedControls';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
import { GoldenRoulette } from './GoldenRoulette';

type Streak={days:number;broken:number;cost:number;milestones:number[]};
type GoldStatus={available:boolean;days_until?:number;next_date?:string|null};
const goals=[3,7,15,30,60,90,180,365];
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export function LoginStreak({menuOpen}:{menuOpen:boolean}){
 const {lang}=useI18n(),{me,refresh}=useMe(),toast=useToast();
 const [state,setState]=useState<Streak|null>(null),[goldStatus,setGoldStatus]=useState<GoldStatus|null>(null);
 const [failed,setFailed]=useState(false),[goldFailed,setGoldFailed]=useState(false),[attempt,setAttempt]=useState(0);
 const [celebrate,setCelebrate]=useState(false),[details,setDetails]=useState(false),[busy,setBusy]=useState(false),[gold,setGold]=useState(false);
 const [target,setTarget]=useState<HTMLElement|null>(null);
 const swipeStart=useRef<number|null>(null);
 const retry=()=>setAttempt(n=>n+1);
 function loadGold(){void rpc<GoldStatus>('golden_spin_status').then(s=>{
  setGoldStatus(s);setGoldFailed(false);
 }).catch(()=>{setGoldStatus(null);setGoldFailed(true);});}
 useEffect(()=>{setTarget(menuOpen?document.getElementById('menu-streak-slot'):null);},[menuOpen]);
 useEffect(()=>{if(!menuOpen)setDetails(false);},[menuOpen]);
 useEffect(()=>{
  if(!me?.id)return;
  let live=true;
  setState(null);setGoldStatus(null);setFailed(false);setGoldFailed(false);
  async function load(){
   let claim:{claimed:boolean;streak:number;bonus?:number}|null=null;
   try{claim=await rpc('claim_daily_login');}catch{if(live)setFailed(true);}
   if(!live)return;
   if(claim?.claimed){setCelebrate(true);if(claim.bonus)toast.ok('جوائز سلسلة الدخول +'+claim.bonus);void refresh();}
   // A failed claim must not hide the existing streak.
   try{const s=await rpc<Streak>('login_streak_status');if(live)setState(s);}
   catch{if(live)setFailed(true);}
   if(!live)return;
   try{const s=await rpc<GoldStatus>('golden_spin_status');if(live)setGoldStatus(s);}
   catch{if(live)setGoldFailed(true);}
  }
  void load();return ()=>{live=false;};
 },[me?.id,attempt]);
 useEffect(()=>{if(!celebrate)return;const t=setTimeout(()=>setCelebrate(false),5500);return ()=>clearTimeout(t);},[celebrate]);
 async function repair(){
  setBusy(true);
  try{const s=await rpc<Streak>('repair_login_streak');setState(s);loadGold();setDetails(false);
   setCelebrate(true);void refresh();toast.ok('تم إصلاح السلسلة');
  }catch(e:any){toast.err(e.message);}finally{setBusy(false);}
 }
 if(!me)return null;
 if(!state)return target?createPortal(<div className="streak-week" role="status">
  <b>{lang==='en'?'Login streak':'سلسلة الدخول'}</b>
  <span>{failed?(lang==='en'?'Could not load your streak.':'تعذر تحميل سلسلة الدخول.'):(lang==='en'?'Loading…':'جارٍ التحميل…')}</span>
  {failed&&<button className="btn ghost" onClick={retry}>{lang==='en'?'Retry':'إعادة المحاولة'}</button>}
 </div>,target):null;
 const tier=state.days>=90?'royal':state.days>=30?'gold':state.days>=15?'pink':state.days>=7?'violet':'blue';
 const today=new Date().getUTCDay(),available=goldStatus?.available===true,remaining=goldStatus?.days_until;
 return <>
  {target&&createPortal(<div className="streak-week">
   <button className="streak-week-main" onClick={()=>setDetails(true)}>
    <span className="streak-week-days" dir="ltr">{weekdays.map((day,i)=>{
     const filled=i<=today&&i>today-state.days;
     return <span key={day} className={filled?'filled':''}><i>{filled?'✓':'○'}</i><small>{day}</small></span>;
    })}</span>
    <span className="streak-week-caption">
     {state.broken?(lang==='en'?'⚠ Streak needs repair':'⚠ السلسلة تحتاج إصلاحاً'):
      available?<Localized text="الروليت الذهبية متاحة"/>:
      remaining!=null?(lang==='en'?remaining+' days to the roulette':'باقي '+remaining+' أيام للروليت'):
      (lang==='en'?'Checking roulette…':'جارٍ التحقق من الروليت')}
     <b>{available?7:remaining!=null?Math.max(0,7-remaining):Math.min(state.days,7)} / 7</b>
    </span>
   </button>
   <button className="gold-unlock" disabled={!available} onClick={()=>{setDetails(false);setGold(true);}}>
    <Localized text="♛ الروليت الذهبية"/> {available?(lang==='en'?'· Open':'· افتح'):'🔒'}
   </button>
   {(failed||goldFailed)&&<button className="btn ghost" onClick={retry}>{lang==='en'?'Retry loading':'إعادة تحميل السلسلة والروليت'}</button>}
  </div>,target)}
  {celebrate&&createPortal(<div className={'login-celebration '+tier} role="status">
   <b><Localized text="✦ دخول يومي"/></b><strong>{state.days} <Localized text="يوم متتالٍ"/></strong>
   <LocalizedButton onClick={()=>setCelebrate(false)} aria-label="إغلاق">✕</LocalizedButton>
  </div>,document.body)}
  {details&&createPortal(<div onTouchStart={e=>{
   const panel=(e.target as HTMLElement).closest('.modal');swipeStart.current=panel&&panel.scrollTop===0?e.touches[0].clientY:null;
  }} onTouchEnd={e=>{if(swipeStart.current!==null&&e.changedTouches[0].clientY-swipeStart.current>90)setDetails(false);swipeStart.current=null;}}>
   <Modal title="سلسلة الدخول والجوائز" onClose={()=>setDetails(false)}>
    <p><Localized text="سلسلتك الحالية"/> {state.days} <Localized text="يوم."/></p>
    {state.broken>0&&<div className="streak-warning"><b>⚠ <Localized text="تحتاج إصلاحاً"/> · {state.broken}</b>
     <button className="btn" disabled={busy} onClick={()=>void repair()}><Localized text="إصلاح مقابل"/> {state.cost} <Localized text="نقطة"/></button>
    </div>}
    {goals.map(n=><div className="list-row" key={n}><b>{n} <Localized text="يوم"/></b>
     <span className="grow">{n*5} <Localized text="نقطة"/></span>
     <small><Localized text={state.milestones.includes(n)?'✓ استلمت':'قيد التقدم'}/></small>
    </div>)}
   </Modal>
  </div>,document.body)}
  {gold&&createPortal(<GoldenRoulette days={state.days} onClose={()=>setGold(false)} onWon={()=>{loadGold();void refresh();}}/>,document.body)}
 </>;
}
