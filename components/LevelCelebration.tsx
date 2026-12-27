'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { useMe } from './Me';
import { levelStyle, levelTier } from '@/lib/level-style';
import { soundPrefs } from '@/lib/ui-sound';
import { supabase } from '@/lib/supabase/client';
import { useI18n } from '@/lib/i18n';

export function LevelCelebration(){
 const {lang}=useI18n();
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
 return <div className={'level-ceremony tier-'+tier+(tier>=10?' high-tier':'')} style={levelStyle(notice.level)} role="status">
  <div className="level-sparks" aria-hidden>{Array.from({length:8},(_,i)=><i key={i} style={{'--i':i} as React.CSSProperties}>✦</i>)}</div>
  <LocalizedButton className="level-close" onClick={()=>{setNotice(null);player.current?.pause();}} aria-label="إغلاق التهنئة">✕</LocalizedButton>
  <div className="level-medallion"><span>{['✦','◈','✧','★','✵','♛','✦','♜','♛','✺'][tier%10]}</span><b>{notice.level}</b></div>
  <div className="level-ceremony-text"><small><Localized text={"ترقية المستوى"} /></small><strong>{lang==='en'?`Congratulations! You reached level ${notice.level}`:`مبروك! وصلت إلى المستوى ${notice.level}`}</strong>
   <span>{lang==='en'?`From ${notice.previous} to ${notice.level}`:`من ${notice.previous} إلى ${notice.level}`}</span>
   {blocked&&notice.url&&<button onClick={()=>play(notice.url)}><Localized text={"تشغيل صوت التهنئة"} /></button>}</div>
 </div>;
}
