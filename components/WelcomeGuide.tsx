'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { soundPrefs } from '@/lib/ui-sound';
import { playGuideVoice, stopGuideVoice } from '@/lib/guide-voice';
import { guideAudioKey } from '@/lib/guide-content';
import { useI18n } from '@/lib/i18n';
import { useMe } from './Me';

const steps=[
 {target:'menu',path:'/',ar:['القائمة الجانبية','اضغط زر القائمة لعرض الأقسام، أو اسحب من حافة الشاشة.'],en:['Sidebar','Tap the menu to see sections, or swipe in from the screen edge.']},
 {target:'menu-profile',path:'/profile',menu:true,ar:['ملفك الشخصي','اضغط صورتك في القائمة لفتح بروفايلك وتعديل إعداداته.'],en:['Your profile','Tap your picture in the menu to open your profile and settings.']},
 {target:'academy',path:'/academy',ar:['الأكاديمية','اضغط الأكاديمية لقراءة الدروس وإرسال الواجبات.'],en:['Academy','Tap Academy to read lessons and submit homework.']},
 {target:'chat',path:'/chat',ar:['الدردشة','افتح الدردشة للتواصل مع الأعضاء وتجربة الردود والملصقات.'],en:['Chat','Open Chat to talk with members and try replies and stickers.']},
 {target:'menu-earnings',path:'/earnings',menu:true,ar:['النقاط والخبرة','افتح القائمة ثم اختر طرق جمع النقاط والخبرة لمراجعة مكافآتك وحدودها.'],en:['Points and EXP','Open the menu and choose Ways to earn points & EXP to review rewards and limits.']}
] as const;
const claims=new Map<string,Promise<boolean>>();
function claim(id:string){
 let request=claims.get(id);
 if(!request){
  request=Promise.resolve(supabase().rpc('claim_guide_tour')).then(({data,error})=>{
   if(error)throw error;return data===true;
  }).finally(()=>claims.delete(id));
  claims.set(id,request);
 }
 return request;
}
function tourActive(value:boolean){window.dispatchEvent(new CustomEvent('guide-tour-active',{detail:value}));}
function menu(value:boolean){window.dispatchEvent(new CustomEvent('guide-tour-menu',{detail:value}));}
function findTarget(name:string){
 return Array.from(document.querySelectorAll<HTMLElement>('[data-tour-target="'+name+'"]'))
  .find(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden')||null;
}
export function WelcomeGuide(){
 const {me,settings}=useMe(),{lang}=useI18n(),path=usePathname();
 const config=settings as unknown as Record<string,unknown>|null;
 const enabled=!!config&&config.guide_enabled!==false;
 const [step,setStep]=useState<number|null>(null),[welcome,setWelcome]=useState(false);
 const [waiting,setWaiting]=useState(false),[rect,setRect]=useState<DOMRect|null>(null);
 const [blocked,setBlocked]=useState(false);
 const active=useRef(false),swipe=useRef<{x:number;y:number}|null>(null);
 const id=me?.id;
 function voiceUrl(key:string){
  const file=config?.[key];
  return typeof file==='string'&&file?supabase().storage.from('ui-sounds').getPublicUrl(file).data.publicUrl:'';
 }
 function voiceAllowed(){
  if(!id||!soundPrefs().enabled)return false;
  try{return localStorage.getItem('guide-sound-'+id)!=='off';}catch{return true;}
 }
 async function speak(key:string){
  const url=voiceUrl(key);if(!url||!voiceAllowed())return;
  const result=await playGuideVoice(url,soundPrefs().volume,'welcome');
  if(result==='blocked')setBlocked(true);
 }
 useEffect(()=>{
  if(!id||!enabled)return;
  let live=true,checking=false,first=true;
  async function check(){
   if(checking||active.current||!live)return;
   checking=true;
   try{
    if(localStorage.getItem('guide-tour-complete-'+id)){
     const {error}=await supabase().rpc('complete_guide_tour');if(error)throw error;
     localStorage.removeItem('guide-tour-complete-'+id);
    }
    const granted=await claim(id!);if(!live)return;
    if(granted){
     active.current=true;tourActive(true);setWaiting(true);setWelcome(false);
     sessionStorage.setItem('guide-welcomed-'+id,'1');
     const fresh=Date.now()-Date.parse(me!.created_at)<86400000;
     await speak(fresh?'guide_audio_welcome_new':'guide_audio_intro');
     if(!live||!active.current)return;
     setWaiting(false);setStep(0);
    }else if(first&&!sessionStorage.getItem('guide-welcomed-'+id)){
     sessionStorage.setItem('guide-welcomed-'+id,'1');setWelcome(true);
     await speak('guide_audio_welcome_return');
    }
    first=false;
   }catch{}finally{checking=false;}
  }
  void check();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void check();},30000);
  const focus=()=>void check();window.addEventListener('focus',focus);
  return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',focus);
   stopGuideVoice('welcome');if(active.current){active.current=false;tourActive(false);menu(false);}};
 // The account and guide setting determine the tour claim.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[id,enabled]);
 useEffect(()=>{if(!welcome)return;const timer=setTimeout(()=>setWelcome(false),5000);return ()=>clearTimeout(timer);},[welcome]);
 function finish(completed=false){
  if(!id)return;
  stopGuideVoice('welcome');active.current=false;setStep(null);setWaiting(false);setBlocked(false);
  menu(false);tourActive(false);
  try{localStorage.setItem('guide-tour-complete-'+id,'1');}catch{}
  void supabase().rpc('complete_guide_tour').then(({error}:{error:unknown})=>{
   if(!error)try{localStorage.removeItem('guide-tour-complete-'+id);}catch{}
  });
  if(completed)void speak('guide_audio_tour_done');
 }
 function go(next:number){
  stopGuideVoice('welcome');setBlocked(false);
  if(next>=steps.length){finish(true);return;}
  setStep(Math.max(0,next));
 }
 useEffect(()=>{
  if(step===null)return;
  const item=steps[step];menu('menu' in item&&item.menu);
  let frame=0;
  const update=()=>{
   const el=findTarget(item.target);
   if(el){const r=el.getBoundingClientRect();setRect(old=>old&&old.x===r.x&&old.y===r.y&&old.width===r.width&&old.height===r.height?old:r);}
   else setRect(null);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const timer=setTimeout(()=>{findTarget(item.target)?.scrollIntoView({block:'nearest',inline:'nearest'});schedule();},100);
  const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);
  const click=(e:MouseEvent)=>{
   const el=(e.target as Element|null)?.closest<HTMLElement>('[data-tour-target]');
   if(el?.dataset.tourTarget===item.target){setTimeout(()=>go(step+1),120);}
  };
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')finish();};
  document.addEventListener('click',click,true);document.addEventListener('keydown',key);
  schedule();
  return ()=>{clearTimeout(timer);cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',schedule);
   window.removeEventListener('scroll',schedule,true);document.removeEventListener('click',click,true);document.removeEventListener('keydown',key);};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[step,path]);
 if(!me||!enabled)return null;
 const item=step===null?null:steps[step],copy=item?(lang==='en'?item.en:item.ar):null;
 const top=rect?rect.top+rect.height/2<window.innerHeight/2:false;
 return <>
  {welcome&&!item&&!waiting&&<div className="guide-welcome" role="status">
   <span>👋 {lang==='en'?'Welcome back, ':'مرحباً بعودتك، '}{me.display_name||me.username}!</span>
   <button onClick={()=>setWelcome(false)} aria-label={lang==='en'?'Close':'إغلاق'}>✕</button>
  </div>}
  {waiting&&<div className="tour-panel tour-bottom" role="status">
   <b>{lang==='en'?'Welcome to ZAIN7 HUB':'أهلاً بك في ZAIN7 HUB'}</b>
   <span>{lang==='en'?'The guide is welcoming you.':'المرشد يرحب بك الآن.'}</span>
   <button className="btn ghost" onClick={()=>{stopGuideVoice('welcome');setWaiting(false);setStep(0);}}>{lang==='en'?'Start tour now':'ابدأ الجولة الآن'}</button>
  </div>}
  {item&&copy&&step!==null&&<>
   {rect&&<div className="tour-highlight" aria-hidden style={{left:rect.left-4,top:rect.top-4,width:rect.width+8,height:rect.height+8}}><span>☝</span></div>}
   <section className={'tour-panel '+(top?'tour-bottom':'tour-top')} aria-label={lang==='en'?'Guided tour':'الجولة التعليمية'}
    onTouchStart={e=>{swipe.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}}
    onTouchEnd={e=>{if(!swipe.current)return;const dx=e.changedTouches[0].clientX-swipe.current.x,dy=e.changedTouches[0].clientY-swipe.current.y;
     swipe.current=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)go(step+((lang==='ar'?dx<0:dx>0)?1:-1));}}>
    <div className="tour-heading"><small>{lang==='en'?'Guide':'المرشد'} · {step+1}/{steps.length}</small>
     <button onClick={()=>finish()} aria-label={lang==='en'?'End tour':'إنهاء الجولة'}>✕</button></div>
    <b>{copy[0]}</b><p>{copy[1]}</p>
    <div className="tour-actions">
     {step>0&&<button className="btn ghost" onClick={()=>go(step-1)}>{lang==='en'?'Back':'السابق'}</button>}
     <button className="btn" onClick={()=>go(step+1)}>{step===steps.length-1?(lang==='en'?'Finish':'إنهاء'):(lang==='en'?'Next':'التالي')}</button>
     <button className="btn ghost" onClick={()=>finish()}>{lang==='en'?'Skip':'تخطي'}</button>
     {voiceUrl(guideAudioKey(item.path))&&voiceAllowed()&&<button className="btn ghost" onClick={()=>void speak(guideAudioKey(item.path))}>{lang==='en'?'Listen':'استمع'}</button>}
    </div>
    {blocked&&<small>{lang==='en'?'Audio playback was blocked by your browser.':'المتصفح منع تشغيل الصوت تلقائياً.'}</small>}
   </section>
  </>}
 </>;
}
