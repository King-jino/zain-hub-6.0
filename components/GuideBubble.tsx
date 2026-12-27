'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import { useFloatingDrag } from './useFloatingDrag';
export { unlocks } from '@/lib/guide-unlocks';
import { unlocks } from '@/lib/guide-unlocks';
import { GuideChat } from './GuideChat';
import { getGuideContent, guideAudioKey } from '@/lib/guide-content';
import { useToast } from './Toast';
import { useI18n } from '@/lib/i18n';
import { playGuideVoice, stopGuideVoice } from '@/lib/guide-voice';
import { soundPrefs } from '@/lib/ui-sound';
const tips:Record<string,string>={
 '/chat':'اختر غرفة من قائمة المحادثات، واضغط مطولاً على الرسالة لعرض خيارات الرد والتفاعل. يمكنك أيضاً فتح بروفايل العضو للتواصل معه.',
 '/academy':'ابدأ بأول درس متاح واقرأ محتواه، ثم افتح واجبه وأرسل إجابتك. بعد قبول الواجب يفتح الدرس التالي في المسار.',
 '/leaderboard':'بدّل بين تبويبات التفاعل والأكاديمية والأرصدة والإنفاق لمشاهدة طرق الترتيب المختلفة.',
 '/store':'افتح بطاقة المنتج للاطلاع على السعر والتفاصيل قبل تأكيد الشراء. يمكنك تجهيز بعض المشتريات من إعدادات بروفايلك.',
 '/tasks':'راجع شروط كل مهمة قبل البدء، ثم افتح المهمة واتبع خطواتها لاستلام جائزتها عند إكمالها.',
 '/challenge':'اقرأ السؤال والخيارات بعناية قبل إرسال الإجابة. تابع التحديات المتاحة من هذه الصفحة.',
 '/wheel':'راجع عدد المحاولات والتكلفة المعروضة قبل تدوير العجلة. تظهر جائزتك بعد انتهاء الدوران.',
 '/dubbing':'اختر مادة الدبلجة المتاحة وسجل صوتك ثم استمع إلى التسجيل قبل تسليمه للمراجعة.',
 '/cinema':'ادخل العرض النشط لمشاهدة البث مع الأعضاء. يمكنك متابعة المشاهدة في شاشة مصغرة عند الانتقال إلى قسم آخر.',
 '/ideas':'اختر نوع المشاركة بين اقتراح وبلاغ مشكلة، واكتب وصفاً واضحاً يساعد الإدارة على مراجعته.',
 '/calendar':'افتح الفعالية لمعرفة موعدها وتفاصيلها. راجع التقويم دورياً للاطلاع على المواعيد القادمة.',
 '/activity':'راجع ملخص نشاطك خلال الأيام الماضية لمعرفة تقدمك في النقاط والخبرة والتعلم.',
 '/teams':'استعرض الفرق والمنافسات التعليمية وتابع تفاصيل المشاركة في كل منها.',
 '/search':'اكتب كلمة في البحث للوصول إلى الأعضاء والدروس والمنتجات ذات الصلة.',
 '/arcade':'اختر اللعبة ثم أنشئ غرفة أو انضم برمزها إذا كانت تدعم اللعب عبر الإنترنت.'
};
export function GuideBubble(){
 const {lang,t}=useI18n();
 const {me,settings}=useMe(),path=usePathname(),toast=useToast();
 const enabled=(settings as unknown as Record<string,unknown>|null)?.guide_enabled!==false;
 const [open,setOpen]=useState(false),[message,setMessage]=useState(''),[sound,setSound]=useState(true);
 const [customTip,setCustomTip]=useState('');
 const [tourActive,setTourActive]=useState(false);
 const [chat,setChat]=useState<'chat'|'intro'|null>(null);
 const clickTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const playbackRequest=useRef(0);
 const info=unlocks[path];
 const floating=useFloatingDrag('guide-position-'+(me?.id||'guest'));
 useEffect(()=>{
  const change=(e:Event)=>{const active=!!(e as CustomEvent<boolean>).detail;setTourActive(active);
   if(active){setOpen(false);setChat(null);playbackRequest.current++;stopGuideVoice('guide');}
  };
  window.addEventListener('guide-tour-active',change);
  return ()=>window.removeEventListener('guide-tour-active',change);
 },[]);
 async function speakFor(section:string,notify=true){
  if(!sound)return;
  const request=++playbackRequest.current;stopGuideVoice('guide');
  const {data,error}=await supabase().from('settings').select('value').eq('key',guideAudioKey(section)).maybeSingle();
  if(request!==playbackRequest.current)return;
  const value=data?.value;
  if(error||typeof value!=='string'||!value){if(notify)toast.err('الصوت غير موجود لهذا القسم');return;}
  const result=await playGuideVoice(supabase().storage.from('ui-sounds').getPublicUrl(value).data.publicUrl,soundPrefs().volume,'guide');
  if(request===playbackRequest.current&&notify&&(result==='blocked'||result==='error'))toast.err('تعذر تشغيل صوت هذا القسم');
 }
 function showChat(mode:'chat'|'intro'){
  setOpen(false);setChat(mode);if(mode==='intro')void speakFor('/intro',false);
 }
 function guideClick(detail:number){
  if(floating.consumeClick())return;
  if(clickTimer.current){clearTimeout(clickTimer.current);clickTimer.current=null;showChat('intro');return;}
  if(detail===0){showChat('chat');return;}
  clickTimer.current=setTimeout(()=>{clickTimer.current=null;showChat('chat');},320);
 }
 function changeSound(value:boolean){
  setSound(value);if(me?.id)try{localStorage.setItem('guide-sound-'+me.id,value?'on':'off');}catch{}
  if(!value){playbackRequest.current++;stopGuideVoice('guide');}
 }
 useEffect(()=>{
  if(!me?.id||!enabled)return;
  try{setSound(localStorage.getItem('guide-sound-'+me.id)!=='off');}catch{}

  playbackRequest.current++;stopGuideVoice('guide');
 },[me?.id,path,enabled]);
 useEffect(()=>{
  if(!me?.id||!enabled||tourActive)return;
  try{
   const k='guide-seen-'+me.id,seen=JSON.parse(localStorage.getItem(k)||'[]') as string[];
   const available=Object.values(unlocks).filter(v=>v.level<=me.level&&!seen.includes(v.title));
   if(available.length){const titles=available.map(v=>v.title);localStorage.setItem(k,JSON.stringify([...seen,...titles]));
    setCustomTip('');setMessage(lang==='en'?'Available sections: '+titles.map(t).join(', ')+'. Tap the guide for help.':'الأقسام المتاحة الآن: '+titles.join('، ')+'. اضغط فقاعة المرشد لأي شرح.');setOpen(true);}
  }catch{}
 },[me?.id,me?.level,enabled,tourActive,lang]);
 useEffect(()=>{if(!me?.id||!enabled||tourActive||!info||me.level<info.level)return;let live=true;try{const k='guide-visited-'+me.id;const seen=JSON.parse(localStorage.getItem(k)||'[]') as string[];if(!seen.includes(path)){localStorage.setItem(k,JSON.stringify([...seen,path]));if(!chat){
  setMessage(t(info.title)+' · '+(lang==='en'?'Loading explanation…':info.help));setCustomTip(lang==='en'?'':tips[path]||'');setOpen(true);
  void getGuideContent(path,lang).then(c=>{if(live){setMessage(t(info.title)+' · '+c.explain);setCustomTip(c.examples);}}).catch(()=>{});
 }}}catch{}return ()=>{live=false;};},[path,me?.id,me?.level,chat,enabled,tourActive,lang]);
 useEffect(()=>()=>{playbackRequest.current++;stopGuideVoice('guide');if(clickTimer.current)clearTimeout(clickTimer.current);},[]);
 if(!me||!enabled||tourActive)return null;
 return <>
 <LocalizedButton className="guide-bubble" style={floating.style} {...floating.handlers} aria-label="محادثة المرشد، اضغط مرتين للتعريف" title="ضغطة للمحادثة، ضغطتان للتعريف" onClick={e=>guideClick(e.detail)}>
 <span className="guide-mark"><b>Z</b><small><Localized text={"المرشد"} /></small></span></LocalizedButton>
 {chat&&<GuideChat key={chat} initialIntro={chat==='intro'} level={me.level} isAdmin={me.role==='admin'}
  onClose={()=>{setChat(null);playbackRequest.current++;stopGuideVoice('guide');}} onSpeak={section=>void speakFor(section)} sound={sound} onSound={changeSound}/>}
 {open&&<aside className="guide-tip-panel" aria-label={lang==='en'?'Learning guide':'المرشد التعليمي'}>
 <div className="tour-heading"><b>{lang==='en'?'Learning guide':'المرشد التعليمي'}</b><button onClick={()=>{setOpen(false);playbackRequest.current++;stopGuideVoice('guide');}} aria-label={lang==='en'?'Close':'إغلاق'}>✕</button></div>
 <p>{message}</p>{info && message.startsWith(info.title) && customTip&& <p className="muted">{customTip}</p>}{!info && <p className="muted">من قائمة الأقسام يمكنك الوصول إلى الدردشة والأكاديمية والمتجر. الأقسام المقفلة تفتح مع تقدم مستواك، واضغط عليّ في أي وقت لإعادة الشرح.</p>}<label className="row"><input type="checkbox" checked={sound} onChange={e=>{
  changeSound(e.target.checked);
 }}/> <Localized text={"صوت المرشد"} /></label>
 {sound&&<button className="btn ghost" onClick={()=>void speakFor(path)}><Localized text={"تشغيل الشرح الصوتي"} /></button>}
 </aside>}
 </>;
}
