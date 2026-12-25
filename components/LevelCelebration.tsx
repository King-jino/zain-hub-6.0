'use client';
import { useEffect, useRef, useState } from 'react';
import { useMe } from './Me';
import { levelStyle, levelTier } from '@/lib/level-style';
import { soundPrefs } from '@/lib/ui-sound';
import { supabase } from '@/lib/supabase/client';

export function LevelCelebration(){
 const {me,settings}=useMe();
 const [notice,setNotice]=useState<{level:number;previous:number;url:string}|null>(null),[blocked,setBlocked]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),player=useRef<HTMLAudioElement|null>(null);
 function play(url:string){
  player.current?.pause();const a=new Audio(url);player.current=a;a.volume=soundPrefs().volume;
  void a.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true));
 }
 useEffect(()=>{
  if(!me?.id||!settings)return;
  try{
   const key='celebrated-level-'+me.id,previous=Number(localStorage.getItem(key)||me.level);
   localStorage.setItem(key,String(me.level));
   if(me.level<=previous)return;
   const config=settings as unknown as Record<string,unknown>,tier=levelTier(me.level);
   const path=config['level_up_audio_'+tier]||config.level_up_audio;
   const url=typeof path==='string'&&path?supabase().storage.from('ui-sounds').getPublicUrl(path).data.publicUrl:'';
   setNotice({level:me.level,previous,url});setBlocked(false);
   if(url&&soundPrefs().enabled)play(url);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>{setNotice(null);player.current?.pause();},8000);
  }catch{}
 },[me?.id,me?.level,settings]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);player.current?.pause();},[]);
 if(!notice)return null;
 const tier=levelTier(notice.level);
 return <div className={'level-ceremony tier-'+tier+(tier>=10?' high-tier':'')} style={levelStyle(notice.level)} role="status" dir="rtl">
  <div className="level-sparks" aria-hidden>{Array.from({length:8},(_,i)=><i key={i} style={{'--i':i} as React.CSSProperties}>✦</i>)}</div>
  <button className="level-close" onClick={()=>{setNotice(null);player.current?.pause();}} aria-label="إغلاق التهنئة">✕</button>
  <div className="level-medallion"><span>{['✦','◈','✧','★','✵','♛','✦','♜','♛','✺'][tier%10]}</span><b>{notice.level}</b></div>
  <div className="level-ceremony-text"><small>ترقية المستوى</small><strong>مبروك! وصلت إلى المستوى {notice.level}</strong>
   <span>من {notice.previous} إلى {notice.level}</span>
   {blocked&&notice.url&&<button onClick={()=>play(notice.url)}>تشغيل صوت التهنئة</button>}</div>
 </div>;
}
