'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Cinema } from './Cinema';

export function CinemaDock({allowed=true}:{allowed?:boolean}){
 const path=usePathname(),router=useRouter();
 const [mounted,setMounted]=useState(false),[active,setActive]=useState(false);
 const [pos,setPos]=useState({x:12,y:95});
 useEffect(()=>{if(path==='/cinema'&&allowed)setMounted(true);},[path,allowed]);
 const mini=path!=='/cinema';
 if(!mounted||(!mini&&!allowed))return null;
 if(mini&&!active)return null;
 return <div className={mini?'cinema-dock mini':'cinema-dock full'}
 style={mini?{left:pos.x,top:pos.y}:undefined}>
 {mini&&<div className="dock-handle" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.dataset.drag='1';}}
 onPointerMove={e=>{if(e.currentTarget.dataset.drag)setPos({x:Math.max(0,Math.min(window.innerWidth-190,e.clientX-90)),y:Math.max(0,Math.min(window.innerHeight-120,e.clientY-15))});}}
 onPointerUp={e=>{delete e.currentTarget.dataset.drag;}} onPointerCancel={e=>{delete e.currentTarget.dataset.drag;}}>
 <span><Localized text={"⠿ السينيما"} /></span><button onPointerDown={e=>e.stopPropagation()} onClick={()=>router.push('/cinema')}>⛶</button></div>}
 <Cinema onSessionChange={setActive}/>
 </div>;
}
