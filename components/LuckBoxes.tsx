'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
export function LuckBoxes(){
 const {me,refresh}=useMe(),toast=useToast();
 const [busy,setBusy]=useState(false),[result,setResult]=useState<{label:string;xp:number;left:number}|null>(null);
 const [config,setConfig]=useState<{cost:number;daily:number;prizes:{label:string;xp:number;weight:number}[]}|null>(null);
 useEffect(()=>{void supabase().from('settings').select('value').eq('key','luck_boxes').maybeSingle()
 .then(({data}:{data:{value:any}|null})=>setConfig(data?.value||null));},[]);
 async function open(){
  if(busy)return;setBusy(true);setResult(null);
  try{
   const r=await rpc<{label:string;xp:number;left:number}>('open_luck_box');
   setTimeout(()=>{setResult(r);setBusy(false);void refresh();},1200);
  }catch(e:any){setBusy(false);toast.err(e.message);}
 }
 return <section className="arcade-panel"><h2><Localized text={"🎁 صناديق الحظ"} /></h2>
 <div className={'luck-box-art '+(busy?'opening':'')} aria-hidden>🎁</div>
 <p><Localized text={"افتح صندوقاً واحصل على جائزة من الجوائز التي تحددها الإدارة. تظهر التكلفة قبل الفتح."} /></p>
 {config&&<p className="badge"><Localized text={"التكلفة"} /> {config.cost} <Localized text={"⭐ · الحد اليومي"} /> {config.daily}</p>}
 {config&&<details><summary><Localized text={"الجوائز المحتملة"} /></summary>{config.prizes.map((p,i)=><p key={i}>{p.label} <Localized text={"· وزن"} /> {p.weight}</p>)}</details>}
 <button className="btn" disabled={busy||!me||!config||me.xp_balance<config.cost} onClick={()=>void open()}>{busy?'جارٍ فتح الصندوق…':<Localized text={"فتح صندوق"} />}</button>
 {result&&<p role="status">🎉 {result.label} · {result.xp} <Localized text={"نقطة · المتبقي اليوم"} /> {result.left}</p>}
 </section>;
}
