'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
import { GoldenRoulette } from './GoldenRoulette';
import { useI18n } from '@/lib/i18n';
type Streak={days:number;broken:number;cost:number;milestones:number[]};
const goals=[3,7,15,30,60,90,180,365];
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export function LoginStreak({menuOpen}:{menuOpen:boolean}){
 const {lang}=useI18n();
 const {me,refresh}=useMe(),toast=useToast();
 const [state,setState]=useState<Streak|null>(null),[celebrate,setCelebrate]=useState(false),[details,setDetails]=useState(false),[busy,setBusy]=useState(false);
 const [target,setTarget]=useState<HTMLElement|null>(null);
 const [gold,setGold]=useState(false),[available,setAvailable]=useState(false);
 function loadGold(){void rpc<{available:boolean}>('golden_spin_status').then(s=>setAvailable(s.available)).catch(()=>setAvailable(false));}
 const swipeStart=useRef<number|null>(null);
 useEffect(()=>{setTarget(menuOpen?document.getElementById('menu-streak-slot'):null);},[menuOpen]);
 useEffect(()=>{if(!menuOpen)setDetails(false);},[menuOpen]);
 useEffect(()=>{if(!me?.id)return;let live=true;
  void rpc<{claimed:boolean;streak:number;bonus?:number}>('claim_daily_login').then(async r=>{
   const s=await rpc<Streak>('login_streak_status');if(!live)return;setState(s);loadGold();
   if(r.claimed){setCelebrate(true);if(r.bonus)toast.ok('جوائز سلسلة الدخول +'+r.bonus);void refresh();}
  }).catch(()=>{});return ()=>{live=false;};
 },[me?.id]);
 useEffect(()=>{if(!celebrate)return;const t=setTimeout(()=>setCelebrate(false),5500);return ()=>clearTimeout(t);},[celebrate]);
 async function repair(){setBusy(true);try{const s=await rpc<Streak>('repair_login_streak');setState(s);loadGold();setDetails(false);setCelebrate(true);void refresh();toast.ok('تم إصلاح السلسلة');}catch(e:any){toast.err(e.message);}finally{setBusy(false);}}
 if(!me||!state)return null;
 const tier=state.days>=90?'royal':state.days>=30?'gold':state.days>=15?'pink':state.days>=7?'violet':'blue';
 const today=new Date().getUTCDay();
 return <>
  {target&&createPortal(<div className="streak-week">
   <button className="streak-week-main" onClick={()=>setDetails(true)}>
    <span className="streak-week-days" dir="ltr">{weekdays.map((day,i)=>{const filled=i<=today&&i>today-state.days;return <span key={day} className={filled?'filled':''}><i>{filled?'✓':'○'}</i><small>{day}</small></span>;})}</span>
    <span className="streak-week-caption">{state.broken?(lang==='en'?'⚠ Streak needs repair':'⚠ السلسلة تحتاج إصلاحاً'):available?<Localized text={"الروليت الذهبية متاحة"} />:lang==='en'?`${7-(state.days%7)} days to the roulette`:`باقي ${7-(state.days%7)} أيام للروليت`} <b>{state.days%7||Math.min(state.days,7)}/7</b></span>
   </button>
   <button className="gold-unlock" disabled={!available} onClick={()=>{setDetails(false);setGold(true);}}><Localized text={"♛ الروليت الذهبية"} /> {available?'· افتح':'🔒'}</button>
  </div>,target)}
  {celebrate&&createPortal(<div className={'login-celebration '+tier} role="status"><b><Localized text={"✦ دخول يومي"} /></b><strong>{state.days} <Localized text={"يوم متتالٍ"} /></strong><LocalizedButton onClick={()=>setCelebrate(false)} aria-label="إغلاق">✕</LocalizedButton></div>,document.body)}
  {details&&createPortal(<div onTouchStart={e=>{const panel=(e.target as HTMLElement).closest('.modal');swipeStart.current=panel&&panel.scrollTop===0?e.touches[0].clientY:null;}}
    onTouchEnd={e=>{if(swipeStart.current!==null&&e.changedTouches[0].clientY-swipeStart.current>90)setDetails(false);swipeStart.current=null;}}>
    <Modal title="سلسلة الدخول والجوائز" onClose={()=>setDetails(false)}>
   <p><Localized text={"سلسلتك الحالية"} /> {state.days} <Localized text={"يوم."} /></p>
   {state.broken>0&&<div className="streak-warning"><b>⚠ انقطعت سلسلة من {state.broken} <Localized text={"يوم"} /></b><button className="btn" disabled={busy} onClick={()=>void repair()}><Localized text={"إصلاح مقابل"} /> {state.cost} <Localized text={"نقطة"} /></button></div>}
   {goals.map(n=><div className="list-row" key={n}><b>{n} <Localized text={"يوم"} /></b><span className="grow">{n*5} <Localized text={"نقطة"} /></span><small>{state.milestones.includes(n)?<Localized text={"✓ استلمت"} />:<Localized text={"قيد التقدم"} />}</small></div>)}
  </Modal></div>,document.body)}
  {gold&&createPortal(<GoldenRoulette days={state.days} onClose={()=>setGold(false)} onWon={loadGold}/>,document.body)}
 </>;
}
