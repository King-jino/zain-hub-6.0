'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
type Limits={daily_used:number;daily_cap:number;weekly_used:number;weekly_cap:number;retry_at:string|null;possible:boolean};
export function ShopExpLimits({amount=1}:{amount?:number}){
 const [data,setData]=useState<Limits|null>(null),[now,setNow]=useState(Date.now());
 useEffect(()=>{let active=true;const load=()=>rpc<Limits>('shop_exp_limits',{p_amount:amount}).then(x=>{if(active)setData(x);}).catch(()=>{});
 void load();const t=setInterval(()=>{setNow(Date.now());void load();},15000);return ()=>{active=false;clearInterval(t);};},[amount]);
 if(!data)return null;
 const seconds=data.retry_at?Math.max(0,Math.ceil((Date.parse(data.retry_at)-now)/1000)):0;
 return <div className="card stack"><b><Localized text={"حد شراء الخبرة"} /></b><small><Localized text={"اليوم"} /> {data.daily_used} / 1000 EXP</small>
 <small><Localized text={"آخر 7 أيام"} /> {data.weekly_used} / {data.weekly_cap} EXP</small>
 {!data.possible?<small><Localized text={"هذه الحزمة أكبر من الحد المسموح."} /></small>:seconds>0&&<small><Localized text={"يمكن المحاولة بعد"} /> <b dir="ltr">{Math.floor(seconds/3600)}:{String(Math.floor(seconds%3600/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</b></small>}</div>;
}
