'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

type Config=Record<string,number>;
const labels:Record<string,string>={
  host_points_min:'نقاط المضيف لكل دقيقة بث',host_exp_min:'خبرة المضيف لكل دقيقة بث',
  audience_points_min:'نقاط المضيف لكل دقيقة مشاهدة للجمهور',audience_exp_min:'خبرة المضيف لكل دقيقة مشاهدة للجمهور',
  viewer_points_min:'نقاط المشاهد لكل دقيقة',viewer_exp_min:'خبرة المشاهد لكل دقيقة',
  max_points:'حد النقاط لكل بث',max_exp:'حد الخبرة لكل بث'
};
export function CinemaRewardAdmin() {
  const toast=useToast(),[config,setConfig]=useState<Config|null>(null),[busy,setBusy]=useState(false);
  useEffect(()=>{void rpc<Config|null>('cinema_reward_settings').then(setConfig).catch(()=>{});},[]);
  if(!config)return null;
  async function save() {
    if(!config)return;setBusy(true);
    try {await rpc('set_cinema_reward_settings',{p_config:config});toast.ok('تم حفظ مكافآت السينيما');}
    catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }
  return <section className="card stack"><h2><Localized text={"مكافآت السينيما"} /></h2>
    <p className="muted"><Localized text={"تُحسب الدقائق الكاملة عند انتهاء البث. الحدود لكل عضو في البث الواحد، قبل مضاعفة العضوية."} /></p>
    {Object.entries(labels).map(([k,label])=><label className="f" key={k}><span>{label}</span>
      <input className="input" type="number" min={0} max={k.startsWith('max_')?100000:1000} step={1} value={config[k]??0}
        onChange={e=>setConfig({...config,[k]:Math.max(0,Math.floor(Number(e.target.value)||0))})}/></label>)}
    <button className="btn" disabled={busy} onClick={()=>void save()}><Localized text={"حفظ مكافآت البث"} /></button>
  </section>;
}
