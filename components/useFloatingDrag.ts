'use client';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
export function useFloatingDrag(key:string){
 const [pos,setPos]=useState<{x:number;y:number}|null>(null);
 const drag=useRef<{x:number;y:number;left:number;top:number;moved:boolean}|null>(null);
 const skip=useRef(false),latest=useRef<{x:number;y:number}|null>(null);
 const clamp=(x:number,y:number)=>({x:Math.max(4,Math.min(innerWidth-65,x)),y:Math.max(4,Math.min(innerHeight-65,y))});
 useEffect(()=>{
  try{const v=JSON.parse(localStorage.getItem(key)||'null');if(v){const p=clamp(v.x,v.y);setPos(p);latest.current=p;}}catch{}
  const resize=()=>{if(latest.current){const p=clamp(latest.current.x,latest.current.y);latest.current=p;setPos(p);}};
  window.addEventListener('resize',resize);return ()=>window.removeEventListener('resize',resize);
 },[key]);
 return {style:pos?{left:pos.x,top:pos.y,right:'auto',bottom:'auto'}:undefined,
 handlers:{
  onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>{const r=e.currentTarget.getBoundingClientRect();drag.current={x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};skip.current=false;e.currentTarget.setPointerCapture(e.pointerId);},
  onPointerMove:(e:PointerEvent<HTMLButtonElement>)=>{const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;
   if(Math.abs(dx)+Math.abs(dy)>8)d.moved=true;if(d.moved){const p=clamp(d.left+dx,d.top+dy);latest.current=p;setPos(p);}},
  onPointerUp:()=>{if(drag.current?.moved){skip.current=true;try{localStorage.setItem(key,JSON.stringify(latest.current));}catch{}}drag.current=null;},
  onPointerCancel:()=>{drag.current=null;}
 },
 consumeClick:()=>{if(skip.current){skip.current=false;return true;}return false;}};
}
