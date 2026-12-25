'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import { Modal } from './Ui';
import { levelTier } from '@/lib/level-style';
import { soundPrefs } from '@/lib/ui-sound';
export const unlocks:Record<string,{level:number;title:string;help:string}>={
 '/chat':{level:2,title:'الدردشة',help:'تواصل مع الأعضاء في غرف الدردشة.'},
 '/academy':{level:3,title:'الأكاديمية',help:'اقرأ الدروس وسلم الواجبات.'},
 '/leaderboard':{level:4,title:'المتصدرون',help:'تابع ترتيب الأعضاء.'},
 '/store':{level:5,title:'المتجر',help:'اشتر التخصيصات بنقاطك.'},
 '/tasks':{level:6,title:'المهام',help:'أكمل مهام الموقع.'},
 '/challenge':{level:7,title:'التحدي',help:'شارك في التحديات.'},
 '/wheel':{level:8,title:'عجلة الحظ',help:'اطلع على جوائز العجلة.'},
 '/dubbing':{level:10,title:'الدبلجة',help:'سجل مشاركاتك الصوتية.'},
 '/cinema':{level:12,title:'السينيما',help:'شاهد البث المشترك. يبدأ المضيف البث من المستوى 15.'},
 '/ideas':{level:14,title:'الاقتراحات',help:'أرسل اقتراحاتك وبلاغات المشاكل.'},
 '/calendar':{level:16,title:'التقويم',help:'تابع فعاليات المجتمع.'},
 '/activity':{level:18,title:'إحصائياتي',help:'راجع نشاطك.'},
 '/teams':{level:20,title:'الفرق',help:'شارك في فرق التعلم.'},
 '/search':{level:22,title:'البحث',help:'ابحث عن أعضاء ودروس ومنتجات.'},
 '/arcade':{level:25,title:'قسم الترفيه',help:'اختر لعبة وابدأ اللعب.'}
};
export function GuideBubble(){
 const {me}=useMe(),path=usePathname();
 const [open,setOpen]=useState(false),[message,setMessage]=useState(''),[audio,setAudio]=useState(''),[sound,setSound]=useState(true);
 const [levelNotice,setLevelNotice]=useState<number|null>(null);
 const player=useRef<HTMLAudioElement|null>(null);
 const info=unlocks[path];
 function speak(){if(!sound||!audio)return;player.current?.pause();const a=new Audio(audio);player.current=a;void a.play().catch(()=>{});}
 useEffect(()=>{
  if(!me?.id)return;
  try{setSound(localStorage.getItem('guide-sound-'+me.id)!=='off');}catch{}

  const key='guide_audio_'+path.slice(1);setAudio('');
  void supabase().from('settings').select('key,value').in('key',['guide_audio',key]).then(({data}:{data:{key:string;value:unknown}[]|null})=>{
   const p=data?.find(r=>r.key===key&&typeof r.value==='string'&&r.value)?.value || data?.find(r=>r.key==='guide_audio')?.value;if(typeof p==='string'&&p)setAudio(supabase().storage.from('ui-sounds').getPublicUrl(p).data.publicUrl);
  });
 },[me?.id,path]);
 useEffect(()=>{
  if(!me?.id)return;
  try{
   const k='guide-seen-'+me.id,seen=JSON.parse(localStorage.getItem(k)||'[]') as string[];
   const lk='guide-level-'+me.id,prev=Number(localStorage.getItem(lk)||me.level);
   localStorage.setItem(lk,String(me.level));
   if(me.level>prev){setLevelNotice(me.level);const prefs=soundPrefs();if(prefs.enabled){try{const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=420+levelTier(me.level)*55;gain.gain.setValueAtTime(.08*prefs.volume,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.4);osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.4);osc.onended=()=>{void ctx.close();};}catch{}}}
   const available=Object.values(unlocks).filter(v=>v.level<=me.level&&!seen.includes(v.title));
   if(available.length){const titles=available.map(v=>v.title);localStorage.setItem(k,JSON.stringify([...seen,...titles]));
    setMessage('الأقسام المتاحة الآن: '+titles.join('، ')+'. اضغط فقاعة المرشد لأي شرح.');setOpen(true);}
  }catch{}
 },[me?.id,me?.level]);
 useEffect(()=>{if(!me?.id||!info||me.level<info.level)return;try{const k='guide-visited-'+me.id;const seen=JSON.parse(localStorage.getItem(k)||'[]') as string[];if(!seen.includes(path)){localStorage.setItem(k,JSON.stringify([...seen,path]));setMessage(info.title+' · '+info.help);setOpen(true);}}catch{}},[path,me?.id,me?.level]);
 useEffect(()=>()=>{player.current?.pause();},[]);
 if(!me)return null;
 return <>
 <button className="guide-bubble" aria-label="المرشد التعليمي" onClick={()=>{
  setMessage(info?info.title+' · '+info.help:'أهلاً بك في ZAIN7 HUB. ابدأ من الرئيسية وتابع تقدمك في بروفايلك. تفتح الأقسام تدريجياً حتى المستوى 25.');setOpen(true);speak();
 }}><span className="guide-eyes"><i/><i/></span></button>
 {open&&<Modal title="المرشد التعليمي" onClose={()=>{setOpen(false);player.current?.pause();}}>
 <p>{message}</p><label className="row"><input type="checkbox" checked={sound} onChange={e=>{
  setSound(e.target.checked);localStorage.setItem('guide-sound-'+me.id,e.target.checked?'on':'off');if(!e.target.checked)player.current?.pause();
 }}/> صوت المرشد</label>
 {audio&&sound&&<button className="btn ghost" onClick={speak}>تشغيل الشرح الصوتي</button>}
 </Modal>}
 {levelNotice!==null&&<div className={'level-celebrate celebration-'+levelTier(levelNotice)} role="status">
 <span>✦</span><b>مبروك! المستوى {levelNotice}</b><button onClick={()=>setLevelNotice(null)} aria-label="إغلاق">✕</button></div>}
 </>;
}
