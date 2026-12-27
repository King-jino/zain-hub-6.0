'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { matchGuideTopics, type CommunityHit } from '@/lib/guide-knowledge';

type Hit=CommunityHit;
const groups:Record<string,string>={member:'الأعضاء',lesson:'الدروس',product:'المتجر',room:'غرف الدردشة'};
export default function SearchPage() {
  const [query,setQuery]=useState(''), [hits,setHits]=useState<Hit[]>([]);
  const [loading,setLoading]=useState(false), [error,setError]=useState('');
  const topics=matchGuideTopics(query);
  useEffect(()=>{
    let live=true;
    if(query.trim().length<2) {setHits([]);setLoading(false);setError('');return;}
    setLoading(true);setError('');
    const timer=setTimeout(()=>{
      void rpc<Hit[]>('community_search',{p_query:query}).then(r=>{if(live)setHits(r);})
        .catch(e=>{if(live){setError(e.message);setHits([]);}}).finally(()=>{if(live)setLoading(false);});
    },250);
    return ()=>{live=false;clearTimeout(timer);};
  },[query]);
  return <section className="v6-page stack"><header><span className="eyebrow">ZAIN7 HUB</span><h1><Localized text={"البحث الشامل"} /></h1>
    <p className="muted"><Localized text={"ابحث في الأعضاء والدروس والمنتجات والغرف العامة."} /></p></header>
    <LocalizedInput className="input" type="search" autoFocus placeholder="اكتب حرفين على الأقل…" aria-label="البحث في الموقع"
      value={query} maxLength={80} onChange={e=>setQuery(e.target.value)} />
    {query.trim().length>=2&&topics.length>0&&<section className="card stack"><h2><Localized text={"شرح المرشد والأقسام"} /></h2>
      {topics.slice(0,5).map(t=><Link className="list-row" key={t.path} href={t.path}><span className="grow"><b>{t.title}</b><br/><small className="muted">{t.explain}</small></span><span>‹</span></Link>)}
    </section>}
    {query.trim().length<2?<p className="muted"><Localized text={"ابدأ بكتابة اسم أو كلمة للبحث."} /></p>:loading?<p role="status"><Localized text={"جارٍ البحث…"} /></p>:
      error?<p role="alert">{error}</p>:hits.length===0?<p className="muted"><Localized text={"لا توجد نتائج مطابقة."} /></p>:
      Object.entries(groups).map(([kind,label])=>{const rows=hits.filter(h=>h.kind===kind);return rows.length>0&&
        <section key={kind} className="card stack"><h2>{label}</h2>{rows.map(h=><Link className="list-row" key={h.id} href={h.href}>
          <span className="grow"><b>{h.title}</b><br/><small className="muted">{h.subtitle}</small></span><span>‹</span>
        </Link>)}</section>;})}
  </section>;
}
