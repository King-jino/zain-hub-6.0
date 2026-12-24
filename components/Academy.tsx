'use client';
import { useCallback, useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { Empty, Skeletons } from './Ui';
import { RichText, LessonAttachments, type Attachment } from './RichLesson';
import { HomeworkComposer } from './HomeworkComposer';
import { HubIcon } from './HubIcon';

type Lesson = { id:string; track:string; title:string; exp:number; points:number; open:boolean; body:string|null;
  media_url:string|null; task:string|null; status:string|null; stars:number|null; feedback:string|null; attachments:Attachment[] };
export function LessonMedia({ url }: { url:string }) {
  if(!/^https:\/\//i.test(url)) return null;
  const yt=url.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/)?.[1];
  if(yt) return <iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title="الدرس" allowFullScreen style={{width:'100%',aspectRatio:'16/9',border:0,borderRadius:14}} />;
  if(/\.(mp3|m4a|wav|ogg)(\?|$)/i.test(url)) return <audio controls src={url} />;
  if(/\.(mp4|webm)(\?|$)/i.test(url)) return <video controls playsInline src={url} />;
  return <a className="btn ghost" href={url} target="_blank" rel="noreferrer">فتح مادة الدرس</a>;
}
const statusLabel=(l:Lesson)=>!l.open?'مقفل':l.status==='accepted'?'مقبول':l.status==='pending'?'بانتظار التقييم':l.status==='redo'?'إعادة المحاولة':'متاح';
export function Academy() {
  const {me}=useMe();
  const [list,setList]=useState<Lesson[]|null>(null), [error,setError]=useState('');
  const [lesson,setLesson]=useState<string|null>(null), [task,setTask]=useState<string|null>(null);
  const allowed=!!me && !me.banned;
  const load=useCallback(()=>{setError('');void rpc<Lesson[]>('get_academy').then(setList).catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(allowed)load();},[allowed,load]);
  if(!me) return <Skeletons />;
  if(!allowed) return <Empty title="الأكاديمية غير متاحة لهذا الحساب" />;
  if(error) return <Empty icon="⚠️" title={error} />;
  if(!list) return <Skeletons />;
  const tracks=[...new Set(list.map(l=>l.track))];
  const completed=list.filter(l=>l.status==='accepted').length;
  return <div className="academy-v5 stack">
    <header className="academy-heading"><div className="academy-heading-icon"><HubIcon name="book" /></div>
      <div><h1>الأكاديمية</h1><p className="muted">مسارات التعلم والدروس والواجبات</p></div>
      <span className="badge blue">{completed} / {list.length} مكتمل</span></header>
    {list.length===0 && <Empty icon="📚" title="لا توجد دروس بعد" />}
    {tracks.map(track=>{
      const lessons=list.filter(l=>l.track===track);
      return <section key={track} className="stack academy-track">
        <div className="academy-track-head"><div><small>مسار التعلم</small><h2>{track}</h2></div>
          <span className="badge">{lessons.filter(l=>l.status==='accepted').length} / {lessons.length}</span></div>
        <h3>الدروس</h3>
        <div className="academy-list">{lessons.map((l,i)=><div className="academy-entry" key={l.id}>
          <button className="academy-entry-button" disabled={!l.open} aria-expanded={lesson===l.id} onClick={()=>{
            if(lesson!==l.id) void rpc('mark_lesson_view',{p_lesson:l.id}).catch(()=>{});
            setLesson(lesson===l.id?null:l.id);
          }}><span className="academy-number">{l.open?i+1:'🔒'}</span>
            <span className="grow"><b>{l.title}</b><small>{l.open?'درس في المسار':'يفتح بعد قبول الواجب السابق'}</small></span>
            <span className={'badge '+(l.status==='accepted'?'ok':l.open?'blue':'')}>{statusLabel(l)}</span><span aria-hidden>‹</span>
          </button>
          {l.open && lesson===l.id && <div className="academy-entry-body stack">
            {l.media_url && <LessonMedia url={l.media_url} />}{l.body && <RichText value={l.body} />}<LessonAttachments items={l.attachments || []} />
          </div>}
        </div>)}</div>
        <h3>الواجبات</h3>
        <div className="academy-list">{lessons.map((l,i)=><div className="academy-entry" key={l.id}>
          <button className="academy-entry-button" disabled={!l.open} aria-expanded={task===l.id} onClick={()=>setTask(task===l.id?null:l.id)}>
            <span className="academy-number">{l.open?i+1:'🔒'}</span><span className="grow"><b>{l.title}</b>
              <small>{l.open?'واجب الدرس':'يفتح بعد قبول الواجب السابق'}</small></span>
            <span className={'badge '+(l.status==='accepted'?'ok':l.open?'blue':'')}>{statusLabel(l)}</span><span aria-hidden>‹</span>
          </button>
          {l.open && task===l.id && <div className="academy-entry-body stack">
            <RichText value={l.task || ''} /><p className="muted">+{l.exp} EXP · +{l.points} نقطة</p>
            {l.stars && <p>{'⭐'.repeat(l.stars)}</p>}{l.feedback && <p className="card">{l.feedback}</p>}
            {l.status==='pending' && <p className="badge warn">بانتظار التقييم</p>}
            {l.status!=='pending' && l.status!=='accepted' && <HomeworkComposer key={l.id} lessonId={l.id} userId={me.id} done={load} />}
          </div>}
        </div>)}</div>
      </section>;
    })}
  </div>;
}
