'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fmtNum, rpc } from '@/lib/util';
import { Avatar } from '@/components/Avatar';
import { LvBadge } from '@/components/LvBadge';
import { Empty, Skeletons } from '@/components/Ui';
type Kind='active'|'academy'|'rich'|'spender';
type Row={rank:number; user_id:string; username:string; display_name:string|null; avatar_url:string|null;
  equipped_frame:string|null; level:number; score:number; lessons_viewed:number};
const tabs:[Kind,string,string][]=[['active','التفاعل اليومي','◷'],['academy','الأكاديمية','🎓'],['rich','الأرصدة','💰'],['spender','مبذرو الأموال','💸']];
const medals=['🥇','🥈','🥉'];
export default function Page() {
  const [kind,setKind]=useState<Kind>('active'), [rows,setRows]=useState<Row[]|null>(null), [error,setError]=useState('');
  useEffect(()=>{
    let live=true; setRows(null); setError('');
    const load=()=>rpc<Row[]>('v46_leaderboard',{p_kind:kind,p_limit:100}).then(r=>{if(live){setRows(r);setError('');}}).catch(e=>{if(live)setError(e.message);});
    void load();
    const timer=kind==='active'?window.setInterval(()=>{if(document.visibilityState==='visible') void load();},60000):undefined;
    return ()=>{live=false; if(timer) clearInterval(timer);};
  },[kind]);
  function score(r:Row) {
    return kind==='active' ? [fmtNum(Math.floor(Number(r.score)/60)),'دقيقة'] :
      kind==='academy' ? [fmtNum(Number(r.score)),'واجب مقبول'] : [fmtNum(Number(r.score)),'نقطة'];
  }
  const descriptions:Record<Kind,string>={active:'دقائق النشاط في الموقع اليوم، ويتجدد التصنيف كل ٢٤ ساعة حسب توقيت الموقع.',
    academy:'الواجبات المقبولة أولاً، ثم الدروس المفتوحة عند التعادل.',rich:'حسب رصيد النقاط الحالي.',spender:'الإنفاق على المتجر والتبرعات والملصقات هذا الأسبوع.'};
  return <div className="leaderboard-page">
    <header className="leader-hero"><div className="leader-hero-icon" aria-hidden>🏆</div>
      <div><h1><Localized text={"المتصدرون"} /></h1><p><Localized text={"ترتيب المجتمع حسب النشاط والتعلم والرصيد"} /></p></div></header>
    <div className="leader-tabs" role="tablist" aria-label="التصنيف">{tabs.map(([k,label,icon])=>
      <button key={k} role="tab" aria-selected={kind===k} className={kind===k?'selected':''} onClick={()=>setKind(k)}>
        <span aria-hidden>{icon}</span><b>{label}</b></button>)}</div>
    <p className="leader-note">{descriptions[kind]} <Localized text={"أعضاء الإدارة خارج التصنيف."} /></p>
    {error ? <p role="alert">{error}</p> : !rows ? <Skeletons /> : !rows.length ? <Empty title="لا توجد نتائج بعد" /> : <>
      <div className="leader-podium">{rows.slice(0,3).map((r,i)=>
        <Link key={r.user_id} href={`/u/${encodeURIComponent(r.username)}`} className={`leader-winner place-${i+1}`}>
          <span className="winner-medal" aria-label={`المركز ${i+1}`}>{medals[i]}</span>
          <span className="winner-avatar"><Avatar name={r.display_name||r.username} url={r.avatar_url} frame={r.equipped_frame} size={i===0?64:48} /></span>
          <b className="winner-name">{r.display_name||r.username}</b><LvBadge level={r.level} />
          <span className="winner-score"><strong>{score(r)[0]}</strong> {score(r)[1]}</span>
          {kind==='academy' && <small>{fmtNum(Number(r.lessons_viewed))} <Localized text={"درس مفتوح"} /></small>}
        </Link>)}</div>
      {rows.length>3 && <section className="leader-list"><h2><Localized text={"بقية الترتيب"} /></h2>{rows.slice(3).map(r=>
        <Link key={r.user_id} href={`/u/${encodeURIComponent(r.username)}`} className="leader-entry">
          <span className="leader-rank">{r.rank}</span><span className="leader-avatar"><Avatar name={r.display_name||r.username} url={r.avatar_url} frame={r.equipped_frame} size={40} /></span>
          <span className="leader-person"><b>{r.display_name||r.username}</b><LvBadge level={r.level} /></span>
          <span className="leader-score"><strong>{score(r)[0]}</strong><small>{score(r)[1]}</small>
            {kind==='academy' && <small>{fmtNum(Number(r.lessons_viewed))} <Localized text={"درس"} /></small>}</span>
        </Link>)}</section>}
    </>}
  </div>;
}
