'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
const links=[
 ['/admin/guide','المرشد التعليمي','✦'],
 ['/admin','نظرة عامة','▦'],['/admin/users','المستخدمون','👥'],['/admin/chat','الدردشة','💬'],
 ['/admin/academy','الأكاديمية','🎓'],['/admin/dubbing','الدبلجة','🎙'],['/admin/tasks','المهام','🎯'],
 ['/admin/store','المتجر','🛍'],['/admin/contests','التحديات','🧠'],['/admin/calendar','تقويم الفعاليات','📅'],['/admin/teams','المنافسات الجماعية','🏅'],['/admin/ideas','الاقتراحات','💡'],['/admin/settings','الإعدادات','⚙']
];
export function AdminNav() {
  const path=usePathname(), [q,setQ]=useState(''), [open,setOpen]=useState(false);
  const active=links.find(([href]) => href===path) || links[0];
  return <aside className="adm-nav"><div className="adm-brand"><span>🛡</span><div><b><Localized text={"مركز الإدارة"} /></b><small>ZAIN7 HUB</small></div></div>
    <button className="adm-toggle" onClick={() => setOpen(v => !v)} aria-expanded={open}>{active[2]} {active[1]} ▾</button>
    <div className={'adm-links '+(open?'open':'')}><LocalizedInput className="input" placeholder="ابحث في الأقسام" value={q} onChange={e => setQ(e.target.value)} />
      {links.filter(([,name]) => name.includes(q.trim())).map(([href,name,icon]) => <Link key={href} href={href} className={path===href?'active':''} onClick={() => setOpen(false)}>
        <span>{icon}</span>{name}</Link>)}</div>
  </aside>;
}
