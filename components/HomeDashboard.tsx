'use client';
import Link from 'next/link';
import { UpdateBadge } from './UpdateBadge';
import { useMe } from './Me';
import { HubIcon } from './HubIcon';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { CinemaLiveBadge } from './CinemaLiveBadge';

const shortcuts = [
  ['/arcade','قسم الترفيه','ZAIN ARCADE','target'],
  ['/chat','الدردشة','غرف المجتمع','chat'], ['/tasks','مهام الموقع','أنشطة ومكافآت','target'],
  ['/leaderboard','المتصدرون','ترتيب اليوم','trophy'], ['/store','المتجر','تخصيصات وجوائز','bag'],
  ['/dubbing','غرفة الدبلجة','تدريب صوتي','spark'], ['/earnings','النقاط والخبرة','الحدود اليومية','spark'],
  ['/search','البحث الشامل','أعضاء ودروس ومنتجات','search'], ['/calendar','تقويم المجتمع','الفعاليات القادمة','home'],
  ['/activity','إحصائياتي','نشاط آخر 7 أيام','trophy'],
  ['/teams','الفرق والمنافسات','منافسات التعلم الجماعية','users'],
];
export function HomeDashboard() {
  const { me } = useMe();
  const [last,setLast]=useState<{last_lesson:string|null;last_title:string|null;next_lesson:string|null;next_title:string|null}|null>(null);
  useEffect(()=>{if(me)void rpc<typeof last>('learning_overview').then(setLast).catch(()=>{});},[me?.id]);
  const resumeId=last?.next_lesson||last?.last_lesson, resumeTitle=last?.next_title||last?.last_title;
  return <div className="dashboard">
    <CinemaLiveBadge />
    <UpdateBadge />
    <section className="dashboard-hero">
      <div className="dashboard-orbit" aria-hidden="true"><i>✦</i></div>
      <span className="eyebrow">ZAIN7 HUB · COMMUNITY</span>
      <h1>أهلاً {me?.display_name || me?.username || 'بك'} 👋</h1>
      <p>تابع تعلمك وتفاعل مع مجتمعك اليوم.</p>
    </section>
    <div className="dashboard-stats">
      <div><span className="stat-symbol"><HubIcon name="spark" /></span><span><small>رصيد النقاط</small><b>{me?.xp_balance ?? '—'}</b></span></div>
      <div><span className="stat-symbol violet"><HubIcon name="trophy" /></span><span><small>المستوى الحالي</small><b>{me?.level ?? '—'}</b></span></div>
    </div>
    <div className="dashboard-columns">
      <section className="stack">
        <div className="section-title"><h2>تابع التعلم</h2><Link href="/academy">عرض الأكاديمية ‹</Link></div>
        <Link href={resumeId&&resumeTitle?'/academy?lesson='+resumeId:'/academy'} className="dashboard-feature">
          <span className="feature-icon"><HubIcon name="book" /></span>
          <div className="grow"><h3>{resumeTitle||'مسارات الأكاديمية'}</h3><p className="muted">{resumeTitle?'تابع التعلم':'الدروس والواجبات ومتابعة تقدمك'}</p></div>
          <span className="feature-arrow">‹</span>
        </Link>
        <Link href="/academy" className="btn block">الانتقال إلى الأكاديمية</Link>
      </section>
      <section className="stack">
        <div className="section-title"><h2>وصول سريع</h2></div>
        <div className="shortcut-grid">{shortcuts.map(([href,title,sub,icon]) =>
          <Link key={href} href={href} className="shortcut-card">
            <span className="feature-icon"><HubIcon name={icon} /></span>
            <span><b>{title}</b><small>{sub}</small></span>
          </Link>)}</div>
      </section>
    </div>
  </div>;
}
