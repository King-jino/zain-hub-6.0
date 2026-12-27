'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMe } from './Me';
export function UpdateBadge(){
 const {me}=useMe();const [unread,setUnread]=useState(false);
 useEffect(()=>{
  if(!me?.id)return;
  const key='zain-update-read-'+me.id;
  try {setUnread(localStorage.getItem(key)!=='10.3');
   if(location.pathname==='/about'){localStorage.setItem(key,'10.3');setUnread(false);}
  }catch{}
  const read=()=>{try{localStorage.setItem(key,'10.3');}catch{}setUnread(false);};
  window.addEventListener('hub-update-read',read);return ()=>window.removeEventListener('hub-update-read',read);
 },[me?.id]);
 return <Link href="/about" className="update-glow" aria-label="تحديثات الموقع الإصدار 10.3"><span>✦</span> ver: 10.3 {unread&&<i/>}</Link>;
}
export function MarkUpdateRead(){
 const {me}=useMe();
 useEffect(()=>{if(!me?.id)return;try{localStorage.setItem('zain-update-read-'+me.id,'10.3');}catch{}window.dispatchEvent(new Event('hub-update-read'));},[me?.id]);
 return null;
}
