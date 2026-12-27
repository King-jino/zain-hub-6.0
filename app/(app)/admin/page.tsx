'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fmtNum, rpc } from '@/lib/util';
import { Skeletons } from '@/components/Ui';
type Stats={users:number; active_today:number; homework_accepted:number; homework_pending:number; task_claims:number; dubbing_pending:number; points_distributed:number};
export default function Page() {
  const [s,setS]=useState<Stats|null>(null), [error,setError]=useState('');
  useEffect(()=>{rpc<Stats>('admin_site_overview').then(setS).catch(e=>setError(e.message));},[]);
  if(error)return <p role="alert">{error}</p>;
  if(!s)return <Skeletons />;
  return <div className="stack"><section className="adm-dashboard-hero"><small className="muted">ZAIN7 HUB · 4.6</small><h1><Localized text={"نظرة عامة على المجتمع"} /></h1>
    <p className="muted"><Localized text={"تابع نشاط الأعضاء والطلبات المعلقة وانتقل إلى أدوات الإدارة."} /></p></section><div className="grid stats">
    {([['الأعضاء','👥',s.users],['نشطون اليوم','🟢',s.active_today],['واجبات مقبولة','✅',s.homework_accepted],
      ['واجبات معلقة','📝',s.homework_pending],['جوائز المهام المستلمة','🎯',s.task_claims],
      ['دبلجات معلقة','🎙️',s.dubbing_pending],['نقاط موزعة','⭐',s.points_distributed]] as const).map(([label,icon,n])=>
      <div className="card center" key={label}><div style={{fontSize:'1.6rem'}}>{icon}</div><p className="muted">{label}</p><b>{fmtNum(Number(n))}</b></div>)}
    </div><h2><Localized text={"إجراءات سريعة"} /></h2><div className="adm-quick">
      {([['/admin/users','👥','إدارة الأعضاء'],['/admin/chat','💬','إدارة الدردشة'],['/admin/academy','🎓','مراجعة الأكاديمية'],
        ['/admin/dubbing','🎙','مراجعة الدبلجة'],['/admin/tasks','🎯','إدارة المهام'],['/admin/store','🛍','إدارة المتجر']] as const)
        .map(([href,icon,label]) => <Link key={href} href={href}><span>{icon}</span><b>{label}</b></Link>)}</div>
  </div>;
}
