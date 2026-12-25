'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMe } from './Me';

const steps=[
 {title:'افتح بروفايلك',text:'هنا تجد مستواك وألقابك وإعدادات حسابك. اضغط الزر لنفتح ملفك الشخصي.',path:'/profile'},
 {title:'اكتشف طرق كسب النقاط',text:'صفحة النقاط والخبرة تعرض الأنشطة وحدود المكافآت. يمكنك التعلم في الأكاديمية والمشاركة في الأنشطة المتاحة.',path:'/earnings'},
 {title:'عد إلى الرئيسية',text:'من الرئيسية تصل إلى الأقسام المتاحة لك. افتح فقاعة المرشد في أي وقت للحصول على شرح جديد.',path:'/'}
];
export function WelcomeGuide(){
 const {me,settings}=useMe(),router=useRouter();
 const enabled=(settings as unknown as Record<string,unknown>|null)?.guide_enabled!==false;
 const card=useRef<HTMLElement>(null);
 const [step,setStep]=useState<number|null>(null),[welcome,setWelcome]=useState(false);
 useEffect(()=>{
  if(!me?.id||!enabled)return;
  try{
   const key='guide-tour-complete-'+me.id;
   const fresh=Date.now()-Date.parse(me.created_at)<86400000&&me.level<=2;
   if(fresh&&!localStorage.getItem(key)){setStep(0);return;}
   if(!sessionStorage.getItem('guide-welcomed-'+me.id)){
    sessionStorage.setItem('guide-welcomed-'+me.id,'1');setWelcome(true);
   }
  }catch{}
 },[me?.id,enabled]);
 useEffect(()=>{if(!welcome)return;const t=setTimeout(()=>setWelcome(false),4500);return ()=>clearTimeout(t);},[welcome]);
 useEffect(()=>{
  if(step===null)return;
  const panel=card.current;panel?.querySelector('button')?.focus();
  const trap=(e:KeyboardEvent)=>{if(e.key==='Tab'){e.preventDefault();panel?.querySelector('button')?.focus();}
   else if(!panel?.contains(e.target as Node)){e.preventDefault();e.stopPropagation();}};
  document.addEventListener('keydown',trap,true);return ()=>document.removeEventListener('keydown',trap,true);
 },[step]);
 function advance(){
  if(step===null||!me)return;
  router.push(steps[step].path);
  if(step<steps.length-1)setStep(step+1);
  else {try{localStorage.setItem('guide-tour-complete-'+me.id,'1');sessionStorage.setItem('guide-welcomed-'+me.id,'1');}catch{}setStep(null);setWelcome(true);}
 }
 if(!me||!enabled)return null;
 return <>
 {welcome&&<div className="guide-welcome" role="status">👋 مرحباً بعودتك، {me.display_name||me.username}! <button onClick={()=>setWelcome(false)} aria-label="إغلاق">✕</button></div>}
 {step!==null&&<div className="guide-tour-overlay"><section ref={card} className="guide-tour-card" role="dialog" aria-modal="true" aria-label="جولة المرشد">
 <div className="guide-tour-face"><span className="guide-mark"><b>Z</b><small>المرشد</small></span></div>
 <small>مرشد ZAIN7 · {step+1} / {steps.length}</small>
 {step===0&&<h2>أهلاً بك في ZAIN7 HUB!</h2>}
 <h3>{steps[step].title}</h3><p>{steps[step].text}</p>
 <button className="btn" onClick={advance}>{steps[step].title} ‹</button>
 </section></div>}
 </>;
}
