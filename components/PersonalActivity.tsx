'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { fmtNum, rpc } from '@/lib/util';
type Activity={days:{day:string;seconds:number}[];accepted:number;pending:number;views:number;points:number;exp:number};
export function PersonalActivity() {
  const [data,setData]=useState<Activity|null>(null), [error,setError]=useState('');
  useEffect(()=>{let live=true;void rpc<Activity>('personal_activity').then(r=>{if(live)setData(r);})
    .catch(e=>{if(live)setError(e.message);});return ()=>{live=false;};},[]);
  if(error) return <p role="alert">{error}</p>;
  if(!data) return <p><Localized text={"جارٍ تحميل الإحصائيات…"} /></p>;
  const max=Math.max(60,...data.days.map(d=>d.seconds));
  return <section className="v6-page stack"><header><h1><Localized text={"إحصائياتي"} /></h1><p className="muted"><Localized text={"النقاط والخبرة خلال آخر سبعة أيام، وإجمالي تقدمك الدراسي."} /></p></header>
    <div className="v6-grid">{[['النقاط المكتسبة',data.points],['الخبرة المكتسبة',data.exp],
      ['دروس تمت زيارتها',data.views],['واجبات مقبولة',data.accepted],['بانتظار التقييم',data.pending]].map(([label,value])=>
      <div className="card" key={label}><small className="muted">{label}</small><h2>{fmtNum(Number(value))}</h2></div>)}</div>
    <div className="card stack"><h2><Localized text={"وقت التفاعل اليومي"} /></h2><div className="v6-chart">
      {data.days.map(d=><div key={d.day} className="v6-column"><small>{Math.round(d.seconds/60)} د</small>
        <i style={{height:Math.max(3,d.seconds/max*110)}}/><small>{new Intl.DateTimeFormat('ar',{weekday:'short',timeZone:'UTC'}).format(new Date(d.day+'T12:00:00Z'))}</small>
      </div>)}</div><small className="muted"><Localized text={"يُحسب وقت ظهور الموقع في الواجهة."} /></small></div>
  </section>;
}
