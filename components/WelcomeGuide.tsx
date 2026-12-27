'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { soundPrefs } from '@/lib/ui-sound';
import { useMe } from './Me';

const steps=[
 {title:'افتح بروفايلك',text:'هنا تجد مستواك وألقابك وإعدادات حسابك. اضغط الزر لنفتح ملفك الشخصي.',path:'/profile'},
 {title:'اكتشف طرق كسب النقاط',text:'صفحة النقاط والخبرة تعرض الأنشطة وحدود المكافآت. يمكنك التعلم في الأكاديمية والمشاركة في الأنشطة المتاحة.',path:'/earnings'},
 {title:'عد إلى الرئيسية',text:'من الرئيسية تصل إلى الأقسام المتاحة لك. افتح فقاعة المرشد في أي وقت للحصول على شرح جديد.',path:'/'}
];
// مشاركة الطلب أثناء إعادة تشغيل التأثير في وضع التطوير.
const claims=new Map<string,Promise<boolean>>();
function claim(id:string){
 let request=claims.get(id);
 if(!request){
  request=Promise.resolve(supabase().rpc('claim_guide_tour')).then(({data,error})=>{
   if(error)throw error;return data===true;
  }).finally(()=>{claims.delete(id);});
  claims.set(id,request);
 }
 return request;
}
export function WelcomeGuide(){
 const {me,settings}=useMe(),router=useRouter();
 const config=settings as unknown as Record<string,unknown>|null;
 const enabled=!!config&&config.guide_enabled!==false;
 const card=useRef<HTMLElement>(null),player=useRef<HTMLAudioElement|null>(null),active=useRef(false);
 const [step,setStep]=useState<number|null>(null),[welcome,setWelcome]=useState(false);
 const [audioKey,setAudioKey]=useState('');
 const [audioBlocked,setAudioBlocked]=useState(false);
 const url=typeof config?.[audioKey]==='string'&&config[audioKey]
  ?supabase().storage.from('ui-sounds').getPublicUrl(config[audioKey] as string).data.publicUrl:'';
 function play(){
  if(!url||!me?.id||!soundPrefs().enabled)return;
  try{if(localStorage.getItem('guide-sound-'+me.id)==='off')return;}catch{}
  player.current?.pause();const a=new Audio(url);player.current=a;a.volume=soundPrefs().volume;
  void a.play().then(()=>setAudioBlocked(false)).catch(()=>setAudioBlocked(true));
 }
 useEffect(()=>{
  if(audioKey&&url)play();
  return ()=>{player.current?.pause();};
  // تشغيل التسجيل عند تغير موضع الجولة أو توفر ملفه.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[audioKey,url]);
 useEffect(()=>{
  if(!me?.id||!enabled)return;
  let live=true,checking=false,first=true;const id=me.id,created=me.created_at;
  async function check(){
   if(checking||active.current||!live)return;checking=true;
   try{
    // نقل علامة الإكمال المحفوظة في الإصدار السابق على هذا الجهاز.
    if(localStorage.getItem('guide-tour-complete-'+id)){
     const {error}=await supabase().rpc('complete_guide_tour');if(error)throw error;
     localStorage.removeItem('guide-tour-complete-'+id);
    }
    const granted=await claim(id);
    if(!live)return;
    if(granted){
     active.current=true;setWelcome(false);setAudioKey(Date.now()-Date.parse(created)<86400000?'guide_audio_welcome_new':'guide_audio_intro');setStep(0);
     sessionStorage.setItem('guide-welcomed-'+id,'1');
     window.dispatchEvent(new CustomEvent('guide-tour-active',{detail:true}));
    }else if(first&&!sessionStorage.getItem('guide-welcomed-'+id)){
     sessionStorage.setItem('guide-welcomed-'+id,'1');setAudioKey('guide_audio_welcome_return');setWelcome(true);
    }
    first=false;
   }catch{/* إعادة المحاولة عند الاتصال التالي. */}finally{checking=false;}
  }
  void check();
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void check();},30000);
  const focus=()=>void check();window.addEventListener('focus',focus);
  return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',focus);};
 },[me?.id,enabled]);
 useEffect(()=>{if(!welcome)return;const t=setTimeout(()=>setWelcome(false),4500);return ()=>clearTimeout(t);},[welcome]);
 useEffect(()=>{
  if(step===null)return;
  const panel=card.current;panel?.querySelector('button')?.focus();
  const trap=(e:KeyboardEvent)=>{
   if(e.key==='Tab'){
    const buttons=Array.from(panel?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')||[]);
    if(!buttons.length)return;
    const i=buttons.indexOf(document.activeElement as HTMLButtonElement);
    if(e.shiftKey&&i<=0){e.preventDefault();buttons[buttons.length-1].focus();}
    else if(!e.shiftKey&&(i===buttons.length-1||i<0)){e.preventDefault();buttons[0].focus();}
   }else if(!panel?.contains(e.target as Node)){e.preventDefault();e.stopPropagation();}
  };
  document.addEventListener('keydown',trap,true);return ()=>document.removeEventListener('keydown',trap,true);
 },[step]);
 function advance(){
  if(step===null||!me)return;
  router.push(steps[step].path);
  if(step<steps.length-1){setStep(step+1);return;}
  try{localStorage.setItem('guide-tour-complete-'+me.id,'1');}catch{}
  void supabase().rpc('complete_guide_tour').then(({error}:{error:unknown})=>{
   if(!error)try{localStorage.removeItem('guide-tour-complete-'+me.id);}catch{}
  });
  active.current=false;setStep(null);setAudioKey('guide_audio_tour_done');setWelcome(true);
  window.dispatchEvent(new CustomEvent('guide-tour-active',{detail:false}));
 }
 if(!me||!enabled)return null;
 return <>
 {welcome&&<div className="guide-welcome" role="status">👋 {audioKey==='guide_audio_tour_done'?'أحسنت! انتهت الجولة':'مرحباً بعودتك، '+(me.display_name||me.username)+'!'}
  {audioBlocked&&url&&<button onClick={play}><Localized text={"تشغيل الصوت"} /></button>}
  <LocalizedButton onClick={()=>setWelcome(false)} aria-label="إغلاق">✕</LocalizedButton></div>}
 {step!==null&&<div className="guide-tour-overlay"><section ref={card} className="guide-tour-card" role="dialog" aria-modal="true" aria-label="جولة المرشد">
  <div className="guide-tour-face"><span className="guide-mark"><b>Z</b><small><Localized text={"المرشد"} /></small></span></div>
  <small>مرشد ZAIN7 · {step+1} / {steps.length}</small>
  {step===0&&<h2><Localized text={"أهلاً بك في ZAIN7 HUB!"} /></h2>}
  <h3>{steps[step].title}</h3><p>{steps[step].text}</p>
  <button className="btn" onClick={advance}>{steps[step].title} ‹</button>
  {audioBlocked&&url&&<button className="btn ghost" onClick={play}><Localized text={"تشغيل صوت الترحيب"} /></button>}
 </section></div>}
 </>;
}
