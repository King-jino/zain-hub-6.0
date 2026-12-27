'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useMe } from './Me';
const Games=dynamic(()=>import('./Arcade').then(m=>m.Arcade));
const Wheel=dynamic(()=>import('./WheelGame').then(m=>m.WheelGame));
const Boxes=dynamic(()=>import('./LuckBoxes').then(m=>m.LuckBoxes));
type Tab='games'|'wheel'|'boxes';
export function ArcadeHub(){
 const {me}=useMe();const [tab,setTab]=useState<Tab>('games');
 useEffect(()=>{const sync=()=>{const t=new URLSearchParams(location.search).get('tab');setTab(t==='wheel'||t==='boxes'||t==='games'?t:me&&me.level<25&&me.role!=='admin'?'wheel':'games');};sync();window.addEventListener('popstate',sync);return ()=>window.removeEventListener('popstate',sync);},[me?.level,me?.role]);
 function select(t:Tab){setTab(t);window.history.replaceState(null,'','/arcade?tab='+t);}
 return <div className="stack"><div className="leader-tabs">{([['games','الألعاب'],['wheel','عجلة الحظ'],['boxes','صناديق الحظ']] as const).map(([t,label])=>
 <button className={tab===t?'selected':''} key={t} onClick={()=>select(t)}>{label}</button>)}</div>
 {tab==='games'?(me&&me.level>=25||me?.role==='admin'?<Games/>:<div className="card"><Localized text={"🔒 الألعاب الجماعية تفتح عند المستوى 25."} /></div>):tab==='wheel'?<Wheel/>:<Boxes/>}</div>;
}
