'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { Empty, Skeletons } from './Ui';
import { RichText, LessonAttachments, type Attachment } from './RichLesson';
import { HomeworkComposer } from './HomeworkComposer';
import { HubIcon } from './HubIcon';
import { LessonStudyNotes, TrackCertificate, LessonFlashcards } from './AcademyStudyTools';

type Lesson = { id:string; track:string; title:string; exp:number; points:number; open:boolean; body:string|null;
  media_url:string|null; task:string|null; status:string|null; stars:number|null; feedback:string|null; attachments:Attachment[]; reader_count:number; homework_count:number };
type Overview={last_lesson:string|null;saved:string[]};
export function LessonMedia({ url }: { url:string }) {
  if(!/^https:\/\//i.test(url)) return null;
  const yt=url.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/)?.[1];
  if(yt) return <iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title="الدرس" allowFullScreen style={{width:'100%',aspectRatio:'16/9',border:0,borderRadius:14}} />;
  if(/\.(mp3|m4a|wav|ogg)(\?|$)/i.test(url)) return <audio controls src={url} />;
  if(/\.(mp4|webm)(\?|$)/i.test(url)) return <video controls playsInline src={url} />;
  return <a className="btn ghost" href={url} target="_blank" rel="noreferrer"><Localized text={"فتح مادة الدرس"} /></a>;
}
const statusLabel=(l:Lesson)=>!l.open?'مقفل':l.status==='accepted'?'مقبول':l.status==='pending'?'بانتظار التقييم':l.status==='redo'?'إعادة المحاولة':'متاح';
export function Academy() {
  const {me}=useMe();
  const [list,setList]=useState<Lesson[]|null>(null), [error,setError]=useState('');
  const [lesson,setLesson]=useState<string|null>(null), [task,setTask]=useState<string|null>(null);
  const [overview,setOverview]=useState<Overview>({last_lesson:null,saved:[]});
  const [saveError,setSaveError]=useState('');
  const allowed=!!me && !me.banned;
  const load=useCallback(()=>{setError('');void rpc<Lesson[]>('get_academy').then(setList).catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(allowed)load();},[allowed,load]);
  useEffect(()=>{if(!allowed)return;void rpc<Overview>('learning_overview').then(setOverview).catch(()=>{});},[allowed]);
  useEffect(()=>{
    if(!list)return;
    const id=new URLSearchParams(window.location.search).get('lesson');
    if(id && list.some(l=>l.id===id && l.open)) {
      setLesson(id);void rpc('mark_lesson_view',{p_lesson:id}).catch(()=>{});
      requestAnimationFrame(()=>document.getElementById('lesson-'+id)?.scrollIntoView({block:'start'}));
    }
  },[list]);
  function openLesson(id:string) {
    setLesson(id);void rpc('mark_lesson_view',{p_lesson:id}).catch(()=>{});
    requestAnimationFrame(()=>document.getElementById('lesson-'+id)?.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  async function toggleSave(id:string) {
    const saved=overview.saved.includes(id);setSaveError('');
    try {await rpc('set_saved_lesson',{p_lesson:id,p_saved:!saved});
      setOverview(o=>({...o,saved:saved?o.saved.filter(x=>x!==id):[id,...o.saved]}));}
    catch(e:any){setSaveError(e.message);}
  }
  if(!me) return <Skeletons />;
  if(!allowed) return <Empty title="الأكاديمية غير متاحة لهذا الحساب" />;
  if(error) return <Empty icon="⚠️" title={error} />;
  if(!list) return <Skeletons />;
  const tracks=[...new Set(list.map(l=>l.track))];
  const completed=list.filter(l=>l.status==='accepted').length;
  const next=list.find(l=>l.open && l.status!=='accepted' && l.status!=='pending');
  const recent=list.find(l=>l.id===overview.last_lesson && l.open);
  const last=recent && recent.status!=='accepted'?recent:next||recent;
  return <div className="academy-v5 stack">
    <header className="academy-heading"><div className="academy-heading-icon"><HubIcon name="book" /></div>
      <div><h1><Localized text={"الأكاديمية"} /></h1><p className="muted"><Localized text={"مسارات التعلم والدروس والواجبات"} /></p></div>
      <span className="badge blue">{completed} / {list.length} <Localized text="مكتمل"/></span></header>
    <div className="academy-summary"><div><small><Localized text={"مكتملة"} /></small><b>{completed}</b></div><div><small><Localized text={"بانتظار التقييم"} /></small><b>{list.filter(l=>l.status==='pending').length}</b></div><div><small><Localized text={"إعادة المحاولة"} /></small><b>{list.filter(l=>l.status==='redo').length}</b></div></div>
    {(last || next) && <div className="card stack"><h2><Localized text={"متابعة التعلم"} /></h2>
      <p className="muted">{(last || next)?.title}</p>
      <button className="btn" onClick={()=>openLesson((last || next)!.id)}><Localized text={"متابعة الدرس"} /></button></div>}
    {overview.saved.length>0&&<div className="card stack"><h2><Localized text={"مكتبتي"} /></h2>{overview.saved.map(id=>{
      const l=list.find(x=>x.id===id);return l&&<button key={id} className="list-row" onClick={()=>openLesson(id)}>{l.title} ‹</button>;})}</div>}
    {saveError&&<p role="alert">{saveError}</p>}
    {list.length===0 && <Empty icon="📚" title="لا توجد دروس بعد" />}
    {tracks.map(track=>{
      const lessons=list.filter(l=>l.track===track);
      return <section key={track} className="stack academy-track">
        <div className="academy-track-head"><div><small><Localized text={"مسار التعلم"} /></small><h2>{track}</h2></div>
          <span className="badge">{lessons.filter(l=>l.status==='accepted').length} / {lessons.length}</span></div>
        <div className="bar" role="progressbar" aria-label="تقدم المسار" aria-valuenow={Math.round(lessons.filter(l=>l.status==='accepted').length/lessons.length*100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{width:lessons.filter(l=>l.status==='accepted').length/lessons.length*100+'%'}}/></div>
        <TrackCertificate track={track} name={me.display_name||me.username} complete={lessons.filter(l=>l.status==='accepted').length} total={lessons.length}/>
        <h3><Localized text={"الدروس"} /></h3>
        <div className="academy-list">{lessons.map((l,i)=><div className="academy-entry" id={'lesson-'+l.id} key={l.id}>
          <button className="academy-entry-button" disabled={!l.open} aria-expanded={lesson===l.id} onClick={()=>{
            if(lesson!==l.id) void rpc('mark_lesson_view',{p_lesson:l.id}).catch(()=>{});
            setLesson(lesson===l.id?null:l.id);
          }}><span className="academy-number">{l.open?i+1:'🔒'}</span>
            <span className="grow"><b>{l.title}</b><small>{l.open?<Localized text="درس في المسار"/>:<Localized text="يفتح بعد قبول الواجب السابق"/>}</small></span>
            <small className="academy-count" title="عدد القراء">◉ {l.reader_count ?? 0}</small>
            <span className={'badge '+(l.status==='accepted'?'ok':l.open?'blue':'')}><Localized text={statusLabel(l)}/></span><span aria-hidden>‹</span>
          </button>
          {l.open && lesson===l.id && <div className="academy-entry-body stack">
            <button className="btn sm ghost" onClick={()=>void toggleSave(l.id)}><Localized text={overview.saved.includes(l.id)?'إزالة من مكتبتي':'حفظ في مكتبتي'}/></button>
            {l.media_url && <LessonMedia url={l.media_url} />}{l.body && <RichText value={l.body} attachments={l.attachments || []} />}
            <LessonStudyNotes userId={me.id} lessonId={l.id}/>
            <LessonFlashcards userId={me.id} lessonId={l.id}/>
            <LessonAttachments items={(l.attachments || []).filter(a=>!a.path || !l.body?.includes('[[audio:'+a.path+']]'))} />
          </div>}
        </div>)}</div>
        <h3><Localized text={"الواجبات"} /></h3>
        <div className="academy-list">{lessons.map((l,i)=><div className="academy-entry" key={l.id}>
          <button className="academy-entry-button" disabled={!l.open} aria-expanded={task===l.id} onClick={()=>setTask(task===l.id?null:l.id)}>
            <span className="academy-number">{l.open?i+1:'🔒'}</span><span className="grow"><b>{l.title}</b>
              <small>{l.open?<Localized text="واجب الدرس"/>:<Localized text="يفتح بعد قبول الواجب السابق"/>}</small></span>
            <small className="academy-count" title="عدد من سلّموا الواجب">◉ {l.homework_count ?? 0}</small>
            <span className={'badge '+(l.status==='accepted'?'ok':l.open?'blue':'')}><Localized text={statusLabel(l)}/></span><span aria-hidden>‹</span>
          </button>
          {l.open && task===l.id && <div className="academy-entry-body stack">
            <RichText value={l.task || ''} /><p className="muted">+{l.exp} EXP · +{l.points} <Localized text={"نقطة"} /></p>
            {l.stars && <p>{'⭐'.repeat(l.stars)}</p>}{l.feedback && <p className="card">{l.feedback}</p>}
            {l.status==='pending' && <p className="badge warn"><Localized text={"بانتظار التقييم"} /></p>}
            {l.status!=='pending' && l.status!=='accepted' && <HomeworkComposer key={l.id} lessonId={l.id} userId={me.id} done={load} />}
          </div>}
        </div>)}</div>
      </section>;
    })}
  </div>;
}
