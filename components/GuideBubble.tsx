'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import { Modal } from './Ui';
import { levelTier } from '@/lib/level-style';
import { soundPrefs } from '@/lib/ui-sound';
import { useFloatingDrag } from './useFloatingDrag';
export { unlocks } from '@/lib/guide-unlocks';
import { unlocks } from '@/lib/guide-unlocks';
import { GuideChat } from './GuideChat';
import { getGuideContent } from '@/lib/guide-content';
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
 const {me,settings}=useMe(),path=usePathname();
 const enabled=(settings as unknown as Record<string,unknown>|null)?.guide_enabled!==false;
 const [open,setOpen]=useState(false),[message,setMessage]=useState(''),[audio,setAudio]=useState(''),[sound,setSound]=useState(true);
 const [customTip,setCustomTip]=useState('');
 const [chat,setChat]=useState<'chat'|'intro'|null>(null);
 const clickTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [levelNotice,setLevelNotice]=useState<number|null>(null);
 const player=useRef<HTMLAudioElement|null>(null);
 const info=unlocks[path];
 const floating=useFloatingDrag('guide-position-'+(me?.id||'guest'));
 function speak(){if(!sound||!audio)return;player.current?.pause();const a=new Audio(audio);player.current=a;void a.play().catch(()=>{});}
 async function speakIntro(){
  if(!sound)return;
  const {data}=await supabase().from('settings').select('value').eq('key','guide_audio_intro').maybeSingle();
  const value=data?.value;
  if(typeof value==='string'&&value){player.current?.pause();const a=new Audio(supabase().storage.from('ui-sounds').getPublicUrl(value).data.publicUrl);player.current=a;void a.play().catch(()=>{});}
  else speak();
 }
 function showChat(mode:'chat'|'intro'){
  setOpen(false);setChat(mode);if(mode==='intro')void speakIntro();
 }
 function guideClick(detail:number){
  if(floating.consumeClick())return;
  if(clickTimer.current){clearTimeout(clickTimer.current);clickTimer.current=null;showChat('intro');return;}
  if(detail===0){showChat('chat');return;}
  clickTimer.current=setTimeout(()=>{clickTimer.current=null;showChat('chat');},320);
 }
 function changeSound(value:boolean){
  setSound(value);if(me?.id)try{localStorage.setItem('guide-sound-'+me.id,value?'on':'off');}catch{}
  if(!value)player.current?.pause();
 }
 useEffect(()=>{
  if(!me?.id||!enabled)return;
  try{setSound(localStorage.getItem('guide-sound-'+me.id)!=='off');}catch{}

  const key='guide_audio_'+path.slice(1);setAudio('');
  void supabase().from('settings').select('key,value').in('key',['guide_audio',key]).then(({data}:{data:{key:string;value:unknown}[]|null})=>{
   const p=data?.find(r=>r.key===key&&typeof r.value==='string'&&r.value)?.value || data?.find(r=>r.key==='guide_audio')?.value;if(typeof p==='string'&&p)setAudio(supabase().storage.from('ui-sounds').getPublicUrl(p).data.publicUrl);
  });
 },[me?.id,path]);
 useEffect(()=>{
  if(!me?.id)return;
  try{
   if(Date.now()-Date.parse(me.created_at)<86400000 && me.level<=2 && !localStorage.getItem('guide-tour-complete-'+me.id))return;
   const k='guide-seen-'+me.id,seen=JSON.parse(localStorage.getItem(k)||'[]') as string[];
   const lk='guide-level-'+me.id,prev=Number(localStorage.getItem(lk)||me.level);
   localStorage.setItem(lk,String(me.level));
   if(me.level>prev){setLevelNotice(me.level);const prefs=soundPrefs();if(prefs.enabled){try{const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=420+levelTier(me.level)*55;gain.gain.setValueAtTime(.08*prefs.volume,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.4);osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.4);osc.onended=()=>{void ctx.close();};}catch{}}}
   const available=Object.values(unlocks).filter(v=>v.level<=me.level&&!seen.includes(v.title));
   if(available.length){const titles=available.map(v=>v.title);localStorage.setItem(k,JSON.stringify([...seen,...titles]));
    setCustomTip('');setMessage('الأقسام المتاحة الآن: '+titles.join('، ')+'. اضغط فقاعة المرشد لأي شرح.');setOpen(true);}
  }catch{}
 },[me?.id,me?.level,enabled]);
 useEffect(()=>{if(!me?.id||!enabled||!info||me.level<info.level)return;let live=true;try{if(Date.now()-Date.parse(me.created_at)<86400000 && me.level<=2 && !localStorage.getItem('guide-tour-complete-'+me.id))return;const k='guide-visited-'+me.id;const seen=JSON.parse(localStorage.getItem(k)||'[]') as string[];if(!seen.includes(path)){localStorage.setItem(k,JSON.stringify([...seen,path]));if(!chat){
  setMessage(info.title+' · '+info.help);setCustomTip(tips[path]||'');setOpen(true);
  void getGuideContent(path).then(c=>{if(live){setMessage(info.title+' · '+c.explain);setCustomTip(c.examples);}}).catch(()=>{});
 }}}catch{}return ()=>{live=false;};},[path,me?.id,me?.level,chat,enabled]);
 useEffect(()=>()=>{player.current?.pause();if(clickTimer.current)clearTimeout(clickTimer.current);},[]);
 if(!me||!enabled)return null;
 return <>
 <button className="guide-bubble" style={floating.style} {...floating.handlers} aria-label="محادثة المرشد، اضغط مرتين للتعريف" title="ضغطة للمحادثة، ضغطتان للتعريف" onClick={e=>guideClick(e.detail)}>
 <span className="guide-mark"><b>Z</b><small>المرشد</small></span></button>
 {chat&&<GuideChat key={chat} initialIntro={chat==='intro'} level={me.level} isAdmin={me.role==='admin'}
  onClose={()=>{setChat(null);player.current?.pause();}} onSpeak={speak} sound={sound} onSound={changeSound}/>}
 {open&&<Modal title="المرشد التعليمي" onClose={()=>{setOpen(false);player.current?.pause();}}>
 <p>{message}</p>{info && message.startsWith(info.title) && customTip&& <p className="muted">{customTip}</p>}{!info && <p className="muted">من قائمة الأقسام يمكنك الوصول إلى الدردشة والأكاديمية والمتجر. الأقسام المقفلة تفتح مع تقدم مستواك، واضغط عليّ في أي وقت لإعادة الشرح.</p>}<label className="row"><input type="checkbox" checked={sound} onChange={e=>{
  changeSound(e.target.checked);
 }}/> صوت المرشد</label>
 {audio&&sound&&<button className="btn ghost" onClick={speak}>تشغيل الشرح الصوتي</button>}
 </Modal>}
 {levelNotice!==null&&<div className={'level-celebrate celebration-'+levelTier(levelNotice)} role="status">
 <span>✦</span><b>مبروك! المستوى {levelNotice}</b><button onClick={()=>setLevelNotice(null)} aria-label="إغلاق">✕</button></div>}
 </>;
}
