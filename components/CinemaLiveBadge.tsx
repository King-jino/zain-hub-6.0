'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useMe } from './Me';

export function CinemaLiveBadge({lobby=false}:{lobby?:boolean}) {
  const {me}=useMe();
  const [live,setLive]=useState(false);
  useEffect(()=>{
    if(!me?.id){setLive(false);return;}
    let active=true;
    const check=async()=>{try{const s=await rpc<boolean>('cinema_live_status');if(active)setLive(s);}catch{if(active)setLive(false);}};
    void check();const timer=setInterval(()=>void check(),4000);
    return ()=>{active=false;clearInterval(timer);};
  },[me?.id]);
  if(!live)return lobby?<Link className="btn ghost" href="/cinema"><Localized text={"🎬 السينيما"} /></Link>:null;
  return <Link href="/cinema" className={'cinema-live-bubble '+(lobby?'in-lobby':'on-home')}>
    <span className="cinema-live-dot" aria-hidden/> <span><Localized text={"السينيما مباشر"} /></span><span aria-hidden>‹</span>
  </Link>;
}
