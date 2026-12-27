'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { useMe } from './Me';
import { levelStyle, levelTier, levelSoundTier } from '@/lib/level-style';
import { soundPrefs } from '@/lib/ui-sound';
import { playLevelVoice, stopGuideVoice } from '@/lib/guide-voice';
import { supabase } from '@/lib/supabase/client';
import { useI18n } from '@/lib/i18n';

export function LevelCelebration(){
 const {lang}=useI18n();
 const {me,settings}=useMe();
 const [notice,setNotice]=useState<{level:number;previous:number;url:string}|null>(null),[blocked,setBlocked]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),request=useRef(0);
 function stop(){
  request.current++;stopGuideVoice('level');
 }
 function play(url:string){
  const id=++request.current;
  void playLevelVoice(url,soundPrefs().volume).then(result=>{
   if(id===request.current)setBlocked(result==='blocked'||result==='error');
  });
 }
 useEffect(()=>{
  if(!me?.id||!settings)return;
  try{
   const key='celebrated-level-'+me.id,previous=Number(localStorage.getItem(key)||me.level);
   localStorage.setItem(key,String(me.level));
   if(me.level<=previous)return;
   stop();
   const config=settings as unknown as Record<string,unknown>,tier=levelSoundTier(previous,me.level);
   const path=tier===null?'':config['level_up_audio_'+tier]||config.level_up_audio;
   const url=typeof path==='string'&&path?supabase().storage.from('ui-sounds').getPublicUrl(path).data.publicUrl:'';
   setNotice({level:me.level,previous,url});setBlocked(false);
   if(url&&soundPrefs().enabled)play(url);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>{setNotice(null);},8000);
  }catch{}
 },[me?.id,me?.level,settings]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);request.current++;stopGuideVoice('level');},[]);
 if(!notice)return null;
 const tier=levelTier(notice.level);
 return <div className={'level-ceremony tier-'+tier+(tier>=10?' high-tier':'')} style={levelStyle(notice.level)} role="status">
  <div className="level-sparks" aria-hidden>{Array.from({length:8},(_,i)=><i key={i} style={{'--i':i} as React.CSSProperties}>✦</i>)}</div>
  <LocalizedButton className="level-close" onClick={()=>{setNotice(null);stop();}} aria-label="إغلاق التهنئة">✕</LocalizedButton>
  <div className="level-medallion"><span>{['✦','◈','✧','★','✵','♛','✦','♜','♛','✺'][tier%10]}</span><b>{notice.level}</b></div>
  <div className="level-ceremony-text"><small><Localized text={"ترقية المستوى"} /></small><strong>{lang==='en'?`Congratulations! You reached level ${notice.level}`:`مبروك! وصلت إلى المستوى ${notice.level}`}</strong>
   <span>{lang==='en'?`From ${notice.previous} to ${notice.level}`:`من ${notice.previous} إلى ${notice.level}`}</span>
   {blocked&&notice.url&&<button onClick={()=>play(notice.url)}><Localized text={"تشغيل صوت التهنئة"} /></button>}</div>
 </div>;
}
