'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useToast } from '@/components/Toast';
import { useMe } from '@/components/Me';
type Task = {code:string; title:string; description:string; metric:string; target:number; points:number; exp:number; progress:number; claimed:boolean};
const links:Record<string,string>={lesson_read:'/academy',homework:'/academy',purchase:'/store',chat_minutes:'/chat',
  login_streak:'/rewards',donation:'/leaderboard',dubbing:'/dubbing'};
const icons:Record<string,string>={lesson_read:'📖',homework:'📝',purchase:'🛍️',chat_minutes:'💬',login_streak:'🔥',donation:'🎁',dubbing:'🎙️'};
export default function Page() {
  const toast=useToast(), {refresh}=useMe();
  const [tasks,setTasks]=useState<Task[]|null>(null), [error,setError]=useState(''), [busy,setBusy]=useState('');
  const load=useCallback(() => { rpc<Task[]>('site_task_progress').then(setTasks).catch(e=>setError(e.message)); }, []);
  useEffect(()=>{load();},[load]);
  async function claim(code:string) {
    setBusy(code);
    try { const ok=await rpc<boolean>('claim_site_task',{p_code:code}); toast.ok(ok?'استلمت الجائزة':'استُلمت الجائزة مسبقاً'); load(); await refresh(); }
    catch(e) { toast.err(e instanceof Error?e.message:'تعذر الاستلام'); } finally { setBusy(''); }
  }
  return <div className="stack"><h1><Localized text={"🎯 مهام الموقع"} /></h1><p className="muted"><Localized text={"أنجز أنشطة الأكاديمية والتفاعل واستلم جوائز النقاط والخبرة."} /></p>
    {error && <p role="alert">{error}</p>}
    {tasks?.map(t=><section className="card stack" key={t.code}>
      <div className="row between"><h2>{icons[t.metric] || '🎯'} {t.title}</h2><span className="xp">⭐ {t.points} · EXP {t.exp}</span></div>
      <p className="muted">{t.description}</p><div className="bar"><i style={{width:`${Math.min(100,t.progress/t.target*100)}%`}} /></div>
      <small dir="ltr">{Math.min(t.progress,t.target)} / {t.target}</small>
      {t.claimed ? <span className="badge ok"><Localized text={"تم استلام الجائزة"} /></span> : t.progress>=t.target ?
        <button className="btn ok" disabled={!!busy} onClick={()=>claim(t.code)}><Localized text={"استلام الجائزة"} /></button> :
        <Link className="btn ghost" href={links[t.metric] || '/'}><Localized text={"انتقل للنشاط ←"} /></Link>}
    </section>)}
    {!tasks && !error && <p><Localized text={"جارٍ التحميل…"} /></p>}{tasks?.length===0 && <p><Localized text={"لا توجد مهام متاحة."} /></p>}
  </div>;
}
