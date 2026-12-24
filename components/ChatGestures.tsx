'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';

export function MessageGesture({children,onMenu,onReply,onHeart}:{children:ReactNode;onMenu:(rect:DOMRect)=>void;onReply:()=>void;onHeart:()=>void}) {
  const el=useRef<HTMLDivElement>(null), start=useRef<{x:number;y:number}|null>(null), timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const held=useRef(false), lastTap=useRef(0);
  function clear() { if(timer.current) clearTimeout(timer.current); timer.current=null; }
  useEffect(() => () => clear(),[]);
  return <div ref={el} className="cg-gesture" tabIndex={0} aria-label="رسالة، اضغط مطولاً لخياراتها"
    onKeyDown={e=>{if(e.target===el.current && (e.key==='Enter' || (e.shiftKey && e.key==='F10'))) {
      e.preventDefault(); if(el.current) onMenu(el.current.getBoundingClientRect());
    }}}
    onContextMenu={e => { e.preventDefault(); clear(); if(el.current) onMenu(el.current.getBoundingClientRect()); }}
    onPointerDown={e => {
      if((e.target as HTMLElement).closest('button,a,audio,input')) return;
      start.current={x:e.clientX,y:e.clientY}; held.current=false;
      timer.current=setTimeout(() => { held.current=true; if(el.current) onMenu(el.current.getBoundingClientRect()); },480);
    }}
    onPointerMove={e => { if(!start.current) return; if(Math.abs(e.clientX-start.current.x)>12 || Math.abs(e.clientY-start.current.y)>12) clear(); }}
    onPointerCancel={() => { clear(); start.current=null; }}
    onPointerUp={e => {
      clear(); const s=start.current; start.current=null; if(!s || held.current) return;
      if(s.x-e.clientX>55 && Math.abs(e.clientY-s.y)<65) { onReply(); return; }
      if(Math.abs(e.clientX-s.x)<12 && Math.abs(e.clientY-s.y)<12) {
        const now=Date.now(); if(now-lastTap.current<320) { lastTap.current=0; onHeart(); } else lastTap.current=now;
      }
    }}>{children}</div>;
}
export function MentionAvatar({href,username,onMention,children}:{href:string;username?:string;onMention:(s:string)=>void;children:ReactNode}) {
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null), held=useRef(false), start=useRef({x:0,y:0});
  const clear=() => { if(timer.current) clearTimeout(timer.current); timer.current=null; };
  useEffect(() => () => clear(),[]);
  return <Link href={href} onContextMenu={e => { if(username) e.preventDefault(); }}
    onPointerDown={e => { held.current=false; start.current={x:e.clientX,y:e.clientY}; if(username) timer.current=setTimeout(() => { held.current=true; onMention(username); },480); }}
    onPointerMove={e => { if(Math.abs(e.clientX-start.current.x)>12 || Math.abs(e.clientY-start.current.y)>12) clear(); }}
    onPointerUp={clear} onPointerCancel={clear} onClick={e => { if(held.current) { e.preventDefault(); held.current=false; } }}>{children}</Link>;
}
export function MessagePopup({rect,onClose,children}:{rect:DOMRect|null;onClose:()=>void;children:ReactNode}) {
  const [pos,setPos]=useState({top:12,left:12});
  const panel=useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place=() => {
      if(!rect || !panel.current) return;
      const w=panel.current.offsetWidth,h=panel.current.offsetHeight;
      setPos({left:Math.max(10,Math.min(rect.left+rect.width/2-w/2,window.innerWidth-w-10)),
        top:Math.max(10,Math.min(rect.top-h-8>=10?rect.top-h-8:rect.bottom+8,window.innerHeight-h-10))});
    };
    place(); const id=requestAnimationFrame(place);
    const esc=(e:KeyboardEvent) => { if(e.key==='Escape') onClose(); };
    window.addEventListener('keydown',esc); window.addEventListener('resize',place);
    return () => { cancelAnimationFrame(id); window.removeEventListener('keydown',esc); window.removeEventListener('resize',place); };
  },[rect,onClose]);
  if(!rect || typeof document==='undefined') return null;
  return createPortal(<div className="cg-overlay" onClick={onClose}><div ref={panel} className="cg-popup" role="dialog" aria-label="خيارات الرسالة"
    style={pos} onClick={e => e.stopPropagation()}>{children}</div></div>,document.body);
}
