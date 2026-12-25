'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useToast } from './Toast';
type Prize={label:string;xp:number;weight:number};
type Config={cost:number;daily:number;prizes:Prize[]};
export function LuckBoxAdmin(){
 const toast=useToast(),[cfg,setCfg]=useState<Config|null>(null);
 useEffect(()=>{void supabase().from('settings').select('value').eq('key','luck_boxes').maybeSingle()
 .then(({data}:{data:{value:Config}|null})=>setCfg(data?.value||null));},[]);
 if(!cfg)return null;
 function change(i:number,key:keyof Prize,value:string|number){
  if(!cfg)return;setCfg({...cfg,prizes:cfg.prizes.map((p,j)=>j===i?{...p,[key]:value}:p)});
 }
 async function save(){
  if(!cfg||!Number.isInteger(cfg.cost)||cfg.cost<0||!Number.isInteger(cfg.daily)||cfg.daily<1||
   !cfg.prizes.length||cfg.prizes.some(p=>!p.label.trim()||!Number.isInteger(p.xp)||p.xp<0||p.weight<0)||!cfg.prizes.some(p=>p.weight>0)){toast.err('راجع قيم الجوائز والتكلفة');return;}
  const {error}=await supabase().from('settings').upsert({key:'luck_boxes',value:cfg,updated_at:new Date().toISOString()});
  error?toast.err(error.message):toast.ok('تم حفظ صناديق الحظ');
 }
 return <section className="card stack"><h2>إعدادات صناديق الحظ</h2>
 <label className="f">تكلفة الصندوق<input className="input" type="number" min={0} value={cfg.cost} onChange={e=>setCfg({...cfg,cost:+e.target.value})}/></label>
 <label className="f">الحد اليومي<input className="input" type="number" min={1} value={cfg.daily} onChange={e=>setCfg({...cfg,daily:+e.target.value})}/></label>
 {cfg.prizes.map((p,i)=><div key={i} className="row"><input className="input grow" value={p.label} onChange={e=>change(i,'label',e.target.value)} aria-label="اسم الجائزة"/>
 <input className="input" style={{width:75}} type="number" min={0} value={p.xp} onChange={e=>change(i,'xp',+e.target.value)} title="النقاط"/>
 <input className="input" style={{width:75}} type="number" min={0} value={p.weight} onChange={e=>change(i,'weight',+e.target.value)} title="الوزن"/>
 <button className="btn sm danger" onClick={()=>setCfg({...cfg,prizes:cfg.prizes.filter((_,j)=>j!==i)})}>حذف</button></div>)}
 <small>الأعمدة اسم الجائزة، النقاط، وزن الاحتمال.</small>
 <button className="btn ghost" onClick={()=>setCfg({...cfg,prizes:[...cfg.prizes,{label:'جائزة جديدة',xp:5,weight:10}]})}>إضافة جائزة</button>
 <button className="btn" onClick={()=>void save()}>حفظ الصناديق</button></section>;
}
