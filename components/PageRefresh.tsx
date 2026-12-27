'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
export function PageRefresh(){
 const path=usePathname(),[pull,setPull]=useState(0),[loading,setLoading]=useState(false);
 const busy=useRef(false);
 function refresh(){
  if(busy.current)return;
  const draft=Array.from(document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('textarea,input:not([type]),input[type="text"]'))
   .some(el=>el.value.trim()&&(el instanceof HTMLTextAreaElement||el.closest('form')));
  if(draft&&!window.confirm(document.documentElement.lang==='en'?'Refresh and discard your current input?':'تحديث الصفحة وفقدان النص الجاري كتابته؟'))return;
  busy.current=true;setLoading(true);window.location.reload();
 }
 useEffect(()=>{
  let start:{x:number;y:number}|null=null,dist=0;
  const down=(e:TouchEvent)=>{
   const el=e.target as Element;
   if(e.touches.length!==1||window.scrollY>0||el.closest('input,textarea,button,.modal-bg,.sheet-bg,.cc-chat,.online-panel'))return;
   let parent=el.parentElement;
   while(parent&&parent!==document.body){if(parent.scrollTop>0)return;parent=parent.parentElement;}
   start={x:e.touches[0].clientX,y:e.touches[0].clientY};dist=0;
  };
  const move=(e:TouchEvent)=>{
   if(!start)return;
   const dx=e.touches[0].clientX-start.x,dy=e.touches[0].clientY-start.y;
   if(dy<0||Math.abs(dx)>dy*.7){start=null;setPull(0);return;}
   if(dy>8&&e.cancelable)e.preventDefault();
   dist=dy;setPull(Math.min(90,dy*.45));
  };
  const end=()=>{if(!start)return;start=null;setPull(0);if(dist>=140)refresh();dist=0;};
  const cancel=()=>{start=null;dist=0;setPull(0);};
  document.addEventListener('touchstart',down,{passive:true});document.addEventListener('touchmove',move,{passive:false});
  document.addEventListener('touchend',end);document.addEventListener('touchcancel',cancel);
  const restore=()=>{busy.current=false;setLoading(false);setPull(0);};
  window.addEventListener('pageshow',restore);
  return ()=>{document.removeEventListener('touchstart',down);document.removeEventListener('touchmove',move);
   document.removeEventListener('touchend',end);document.removeEventListener('touchcancel',cancel);window.removeEventListener('pageshow',restore);};
 },[path]);
 return <>
  <LocalizedButton className="topbar-action refresh-action" onClick={refresh} disabled={loading} aria-label="تحديث الصفحة" title="تحديث الصفحة">
   <svg viewBox="0 0 24 24" aria-hidden><path d="M20 7v5h-5 M19 12a7 7 0 1 0-2 5 M20 7l-2 3"/></svg>
  </LocalizedButton>
  {(pull>0||loading)&&<div className="refresh-indicator" role="status" style={{top:'calc(var(--site-header-height) + '+Math.max(4,pull-25)+'px)'}}>
   <span className={loading?'spinning':''}>↻</span>{loading?'جارٍ التحديث…':pull>=63?'أفلت للتحديث':'اسحب للتحديث'}
  </div>}
 </>;
}
