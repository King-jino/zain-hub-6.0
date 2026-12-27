'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { useRef, useState } from 'react';
const clock=(s:number) => Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
export function VoiceMessage({src}:{src:string}) {
  const audio=useRef<HTMLAudioElement>(null);
  const [playing,setPlaying]=useState(false), [duration,setDuration]=useState(0), [position,setPosition]=useState(0);
  return <div className="cg-voice">
    <audio ref={audio} src={src} preload="metadata" onLoadedMetadata={e => { if(Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration); }}
      onTimeUpdate={e => setPosition(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setPosition(0); }} />
    <button type="button" aria-label={playing?'إيقاف مؤقت':'تشغيل الصوت'} onClick={() => {
      const a=audio.current; if(!a) return; if(a.paused) void a.play().catch(() => {}); else a.pause();
    }}>{playing?'Ⅱ':'▶'}</button>
    <div className="cg-wave"><span aria-hidden>{Array.from({length:30},(_,i) => <i key={i} className={duration && i/30<position/duration?'played':''}
      style={{height:(7+Math.abs(Math.sin(i*1.71)*Math.cos(i*.27))*22)+'px'}} />)}</span>
      <LocalizedInput type="range" min={0} max={duration || 1} step={.1} value={Math.min(position,duration || 1)} aria-label="موضع الصوت" onChange={e => {
        if(audio.current && duration) { audio.current.currentTime=Number(e.target.value); setPosition(Number(e.target.value)); }
      }} /></div>
    <small>{clock(position || duration)}</small>
  </div>;
}
