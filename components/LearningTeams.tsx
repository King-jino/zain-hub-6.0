'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { fmtDate, fmtNum, rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
type Team={id:string;name:string;members:number};
type Score={id:string;name:string;score:number};
type Season={id:string;title:string;starts_at:string;ends_at:string;reward:number;finalized_at:string|null;scores:Score[]};
type Overview={mine:string|null;teams:Team[];seasons:Season[]};
export function LearningTeams({admin=false}:{admin?:boolean}) {
  const {me}=useMe(),toast=useToast();
  const [data,setData]=useState<Overview|null>(null),[error,setError]=useState('');
  const [name,setName]=useState(''),[busy,setBusy]=useState(false),[form,setForm]=useState(false);
  const [season,setSeason]=useState({title:'',start:'',end:'',reward:100});
  function load(){setError('');void rpc<Overview>('teams_overview').then(setData).catch(e=>setError(e.message));}
  useEffect(()=>{load();},[]);
  async function run(fn:()=>Promise<unknown>,message:string){if(busy)return;setBusy(true);
    try {await fn();toast.ok(message);load();}catch(e:any){toast.err(e.message);}finally{setBusy(false);}}
  async function createSeason(e:React.FormEvent){e.preventDefault();
    if(new Date(season.end)<=new Date(season.start)){toast.err('النهاية يجب أن تكون بعد البداية');return;}
    await run(async()=>{await rpc('season_create',{p_title:season.title,p_start:new Date(season.start).toISOString(),
      p_end:new Date(season.end).toISOString(),p_reward:season.reward});setForm(false);},'تم إنشاء المنافسة');
  }
  return <section className="v6-page stack"><div className="row between"><div><h1><Localized text={"الفرق والمنافسات"} /></h1>
    <p className="muted"><Localized text={"كوّن فريقاً وتنافسوا بقبول واجبات الأكاديمية."} /></p></div>
    {admin&&<button className="btn" onClick={()=>setForm(true)}><Localized text={"منافسة جديدة"} /></button>}</div>
    {error?<p role="alert">{error}</p>:!data?<p><Localized text={"جارٍ التحميل…"} /></p>:<>
      {!admin&&me?.role!=='admin'&&<section className="card stack"><h2><Localized text={"فريقي"} /></h2>{data.mine?
        <><b>{data.teams.find(t=>t.id===data.mine)?.name||'فريقك'}</b><button className="btn ghost" disabled={busy} onClick={()=>{
          if(confirm('مغادرة الفريق؟'))void run(()=>rpc('team_leave'),'غادرت الفريق');}}><Localized text={"مغادرة الفريق"} /></button></>:
        <form className="row" onSubmit={e=>{e.preventDefault();void run(async()=>{await rpc('team_create',{p_name:name});setName('');},'تم إنشاء الفريق');}}>
          <LocalizedInput className="input grow" placeholder="اسم الفريق" required minLength={3} maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
          <button className="btn" disabled={busy}><Localized text={"إنشاء فريق"} /></button></form>}</section>}
      {!admin&&<section className="card stack"><h2><Localized text={"الفرق المتاحة"} /></h2>{data.teams.length===0?<p className="muted"><Localized text={"لا توجد فرق بعد."} /></p>:
        data.teams.map(t=><div key={t.id} className="list-row"><span className="grow"><b>{t.name}</b><br/><small>{t.members} / 20 عضو</small></span>
          {!data.mine&&me?.role!=='admin'&&<button className="btn sm" disabled={busy||t.members>=20} onClick={()=>void run(()=>rpc('team_join',{p_team:t.id}),'تم الانضمام')}><Localized text={"انضمام"} /></button>}</div>)}</section>}
      <section className="stack"><h2><Localized text={"المنافسات الموسمية"} /></h2><p className="muted"><Localized text={"كل واجب مقبول يُسلّم أثناء العضوية والمنافسة يمنح الفريق 10 نقاط ترتيب."} /></p>
        {data.seasons.length===0?<p className="muted"><Localized text={"لا توجد منافسات معلنة."} /></p>:data.seasons.map(s=><article key={s.id} className="card stack">
          <div className="row between"><h3>{s.title}</h3><span className="badge blue">{s.finalized_at?'منتهية':new Date(s.starts_at)>new Date()?'قادمة':new Date(s.ends_at)>new Date()?'جارية':'بانتظار اعتماد النتائج'}</span></div>
          <small className="muted">{fmtDate(s.starts_at)} – {fmtDate(s.ends_at)} <Localized text={"· جائزة كل مساهم في الفريق الفائز"} /> {fmtNum(s.reward)} <Localized text={"نقطة"} /></small>
          {s.scores.length===0?<p className="muted"><Localized text={"لا توجد نتائج بعد."} /></p>:s.scores.map((r,i)=><div className="list-row" key={r.id}>
            <b>{i+1}</b><span className="grow">{r.name}</span><b>{fmtNum(r.score)}</b></div>)}
          {admin&&!s.finalized_at&&new Date(s.ends_at)<=new Date()&&<button className="btn" disabled={busy} onClick={()=>{
            if(confirm('اعتماد النتائج ومنح الجوائز للفائزين؟'))void run(()=>rpc('season_finalize',{p_season:s.id}),'تم اعتماد النتائج');}}><Localized text={"اعتماد النتائج والجوائز"} /></button>}
        </article>)}</section>
    </>}
    {form&&<Modal title="منافسة موسمية جديدة" onClose={()=>setForm(false)}><form className="stack" onSubmit={createSeason}>
      <label className="f"><Localized text={"العنوان"} /><input className="input" required minLength={3} maxLength={100} value={season.title} onChange={e=>setSeason({...season,title:e.target.value})}/></label>
      <label className="f"><Localized text={"البداية"} /><input className="input" type="datetime-local" required value={season.start} onChange={e=>setSeason({...season,start:e.target.value})}/></label>
      <label className="f"><Localized text={"النهاية"} /><input className="input" type="datetime-local" required value={season.end} onChange={e=>setSeason({...season,end:e.target.value})}/></label>
      <label className="f"><Localized text={"جائزة كل مساهم"} /><input className="input" type="number" min={0} max={10000} required value={season.reward} onChange={e=>setSeason({...season,reward:Number(e.target.value)})}/></label>
      <button className="btn" disabled={busy}><Localized text={"نشر المنافسة"} /></button></form></Modal>}
  </section>;
}
