'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { UpdateBadge } from './UpdateBadge';
import { useMe } from './Me';
import { HubIcon } from './HubIcon';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { CinemaLiveBadge } from './CinemaLiveBadge';

const shortcuts = [
  ['/arcade','قسم الترفيه','ZAIN ARCADE','target'],
  ['/chat','الدردشة','غرف المجتمع','chat'], ['/progress','التقدم والمكافآت','المهام والتحديات والنقاط','target'],
  ['/leaderboard','المتصدرون','ترتيب اليوم','trophy'], ['/store','المتجر','تخصيصات وجوائز','bag'],
  ['/dubbing','غرفة الدبلجة','تدريب صوتي','spark'], 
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
      <h1><Localized text={"أهلاً"} /> {me?.display_name || me?.username || 'بك'} 👋</h1>
      <p><Localized text={"تابع تعلمك وتفاعل مع مجتمعك اليوم."} /></p>
    </section>
    <div className="dashboard-stats">
      <div><span className="stat-symbol"><HubIcon name="spark" /></span><span><small><Localized text={"رصيد النقاط"} /></small><b>{me?.xp_balance ?? '—'}</b></span></div>
      <div><span className="stat-symbol violet"><HubIcon name="trophy" /></span><span><small><Localized text={"المستوى الحالي"} /></small><b>{me?.level ?? '—'}</b></span></div>
    </div>
    <div className="dashboard-columns">
      <section className="stack">
        <div className="section-title"><h2><Localized text={"تابع التعلم"} /></h2><Link href="/academy"><Localized text="عرض الأكاديمية ‹"/></Link></div>
        <Link href={resumeId&&resumeTitle?'/academy?lesson='+resumeId:'/academy'} className="dashboard-feature">
          <span className="feature-icon"><HubIcon name="book" /></span>
          <div className="grow"><h3>{resumeTitle||<Localized text="مسارات الأكاديمية"/>}</h3><p className="muted">{resumeTitle?<Localized text={"تابع التعلم"} />:<Localized text="الدروس والواجبات ومتابعة تقدمك"/>}</p></div>
          <span className="feature-arrow">‹</span>
        </Link>
        <Link href="/academy" className="btn block"><Localized text={"الانتقال إلى الأكاديمية"} /></Link>
      </section>
      <section className="stack">
        <div className="section-title"><h2><Localized text={"وصول سريع"} /></h2></div>
        <div className="shortcut-grid">{shortcuts.map(([href,title,sub,icon]) =>
          <Link key={href} href={href} className="shortcut-card">
            <span className="feature-icon"><HubIcon name={icon} /></span>
            <span><b><Localized text={title}/></b><small><Localized text={sub}/></small></span>
          </Link>)}</div>
      </section>
    </div>
  </div>;
}
