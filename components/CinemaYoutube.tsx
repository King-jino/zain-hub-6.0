'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';

type Player={
  getCurrentTime:()=>number;getPlayerState:()=>number;seekTo:(s:number,allow:boolean)=>void;
  playVideo:()=>void;pauseVideo:()=>void;destroy:()=>void;mute:()=>void;unMute:()=>void;
};
type YTApi={Player:new(el:HTMLElement,options:{
  videoId:string;playerVars:Record<string,string|number>;
  events:{onReady:(e:{target:Player})=>void;onStateChange:(e:{data:number;target:Player})=>void;onAutoplayBlocked:()=>void};
})=>Player};
type YTWindow=Window & {YT?:YTApi;onYouTubeIframeAPIReady?:()=>void};
let apiPromise:Promise<YTApi>|null=null;
function youtubeApi() {
  if(apiPromise)return apiPromise;
  const w=window as YTWindow;
  if(w.YT?.Player)return Promise.resolve(w.YT);
  apiPromise=new Promise<YTApi>((resolve,reject)=>{
    const old=w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady=()=>{old?.();if(w.YT?.Player)resolve(w.YT);else reject(new Error('تعذر تحميل يوتيوب'));};
    const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';
    script.onerror=()=>{apiPromise=null;script.remove();reject(new Error('تعذر تحميل يوتيوب'));};
    document.head.appendChild(script);
  });
  return apiPromise;
}
type Timeline={playing:boolean;position_seconds:number;changed_at:string};
const position=(s:Timeline)=>Math.max(0,s.position_seconds+(s.playing?(Date.now()-Date.parse(s.changed_at))/1000:0));
export function CinemaYoutube({videoId,timeline,host,onControl,onEnd}:{
  videoId:string;timeline:Timeline;host:boolean;onControl:(playing:boolean,seconds:number)=>void;onEnd:()=>void;
}) {
  const mount=useRef<HTMLDivElement>(null), player=useRef<Player|null>(null);
  const latest=useRef({timeline,host,onControl,onEnd});latest.current={timeline,host,onControl,onEnd};
  const publishing=useRef(0);
  const [ready,setReady]=useState(false),[blocked,setBlocked]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;const el=mount.current;if(!el)return;
    const child=document.createElement('div');el.appendChild(child);
    void youtubeApi().then(YT=>{
      if(!active)return;
      player.current=new YT.Player(child,{videoId,playerVars:{controls:latest.current.host?1:0,disablekb:latest.current.host?0:1,playsinline:1,enablejsapi:1,origin:window.location.origin},
        events:{
          onReady:({target})=>{if(!active)return;publishing.current=Date.now();target.seekTo(position(latest.current.timeline),true);
            if(latest.current.timeline.playing)target.playVideo();else target.pauseVideo();setReady(true);},
          onStateChange:({data,target})=>{
            if(!active || !latest.current.host)return;
            if(data===0){latest.current.onEnd();return;}
            if(Date.now()-publishing.current>1200 && (data===1 || data===2) && (data===1)!==latest.current.timeline.playing) {
              publishing.current=Date.now();latest.current.onControl(data===1,Math.floor(target.getCurrentTime()));
            }
          },
          onAutoplayBlocked:()=>{if(active)setBlocked(true);}
        }});
    }).catch(()=>{if(active)setError('تعذر تحميل مشغل يوتيوب');});
    return ()=>{active=false;player.current?.destroy();player.current=null;el.replaceChildren();setReady(false);};
  },[videoId]);
  useEffect(()=>{
    if(!ready)return;
    const sync=()=>{
      const p=player.current,s=latest.current.timeline;if(!p)return;
      const actual=p.getCurrentTime(),state=p.getPlayerState(),expected=position(s);
      if(latest.current.host) {
        if(Date.now()-publishing.current<4000 || state===-1 || state===3)return;
        if(Math.abs(actual-expected)>3 && (state===1 || state===2)) {
          publishing.current=Date.now();latest.current.onControl(state===1,Math.floor(actual));
        }
      } else {
        if(Math.abs(actual-expected)>2.5 && state!==3)p.seekTo(expected,true);
        if(s.playing && state!==1 && state!==3)p.playVideo();
        if(!s.playing && state===1)p.pauseVideo();
      }
    };
    sync();const timer=setInterval(sync,2500);return ()=>clearInterval(timer);
  },[ready,timeline.playing,timeline.position_seconds,timeline.changed_at,host]);
  return <div className="cinema-youtube"><div ref={mount} className="cinema-youtube-mount"/>
    {error && <p role="alert">{error}</p>}
    {blocked && <button className="btn cinema-unblock" onClick={()=>{player.current?.unMute();player.current?.playVideo();setBlocked(false);}}><Localized text={"تشغيل العرض"} /></button>}
  </div>;
}
