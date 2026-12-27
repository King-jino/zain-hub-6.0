'use client';
import { useI18n } from '@/lib/i18n';
import { useState } from 'react';
import { rpc } from '@/lib/util';
import { Modal } from './Ui';
import { useToast } from './Toast';
const points=[500,1000,2500,5000,8000,12000,16000,20000];
const sliceAngle=360/points.length;
export function GoldenRoulette({days,onClose,onWon}:{days:number;onClose:()=>void;onWon:()=>void}){
 const toast=useToast();
 const {lang,t}=useI18n();
 const [busy,setBusy]=useState(false),[rotation,setRotation]=useState(0),[result,setResult]=useState<{points:number;exp:number}|null>(null);
 async function spin(){
  if(busy||result)return;setBusy(true);
  try{
   const r=await rpc<{slot:number;points:number;exp:number}>('spin_golden_roulette');
   const target=(360-(r.slot+.5)*sliceAngle+360)%360;
   setRotation(old=>old+2160+((target-old%360+360)%360));
   setTimeout(()=>{setResult(r);setBusy(false);onWon();},5100);
  }catch(e:any){toast.err(e.message);setBusy(false);}
 }
 return <Modal title={t("الروليت الذهبية")} onClose={()=>{if(!busy)onClose();}}>
  <p>{lang==='en'?'Legendary rewards range from 500 points and 1,000 EXP to 20,000 points and 10,000 EXP.':'جوائز أسطورية من 500 نقطة و1000 خبرة إلى 20000 نقطة و10000 خبرة.'}</p>
  <div className="gold-wheel-wrap"><span className="gold-pointer">▼</span>
   <svg viewBox="0 0 300 300" className="gold-wheel" style={{transform:'rotate('+rotation+'deg)'}}>
    {points.map((p,i)=>{const a=(i*sliceAngle-90)*Math.PI/180,b=((i+1)*sliceAngle-90)*Math.PI/180;
     const xy=(t:number)=>[150+138*Math.cos(t),150+138*Math.sin(t)];
     const [x,y]=xy(a),[xx,yy]=xy(b),mid=(a+b)/2;
     return <g key={p}><path d={`M150 150 L${x} ${y} A138 138 0 0 1 ${xx} ${yy} Z`} fill={i%2?'#976018':'#d99d32'} stroke="#ffe3a0" strokeWidth="2"/>
      <text x={150+100*Math.cos(mid)} y={150+100*Math.sin(mid)} textAnchor="middle" dominantBaseline="middle" fill="#211405" fontSize="15" fontWeight="bold">{p}</text></g>;
    })}
    <circle cx="150" cy="150" r="23" fill="#68410d" stroke="#ffe3a0" strokeWidth="4"/>
   </svg>
  </div>
  <button className="btn" disabled={days<7||busy||!!result} onClick={()=>void spin()}>{busy?(lang==='en'?'Spinning…':'تدور العجلة…'):t('لف الروليت الذهبية')}</button>
  {result&&<p role="status">{lang==='en'?`✦ Congratulations! ${result.points} points and ${result.exp} EXP`:`✦ مبروك! ${result.points} نقطة و${result.exp} خبرة`}</p>}
 </Modal>;
}
