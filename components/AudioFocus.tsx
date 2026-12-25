'use client';
import { useEffect } from 'react';
export function AudioFocus() {
  useEffect(()=>{
    const play=(e:Event)=>{
      const current=e.target;
      if(!(current instanceof HTMLAudioElement))return;
      document.querySelectorAll('audio').forEach(a=>{if(a!==current && !a.paused)a.pause();});
    };
    document.addEventListener('play',play,true);
    return ()=>document.removeEventListener('play',play,true);
  },[]);
  return null;
}
