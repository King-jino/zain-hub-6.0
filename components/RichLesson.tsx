'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase/client';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { nativeVoice } from '@/lib/native-recording';
import { useToast } from './Toast';

export type Attachment = { type: 'image' | 'audio'; path?: string; url?: string; label: string };
export function RichEditor({ value, onChange, label, onInsertAudio }: { value: string; onChange: (s: string) => void; label: string; onInsertAudio?: (f:File)=>Promise<string|null> }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const latest=useRef(value);latest.current=value;
  const [inserting,setInserting]=useState(false);
  const [recording,setRecording]=useState(false);
  const recorder=useRef<MediaRecorder|null>(null), stream=useRef<MediaStream|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null), alive=useRef(true);
  const toast=useToast();
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;
    if(timer.current)clearTimeout(timer.current);
    if(recorder.current?.state==='recording')recorder.current.stop();
    stream.current?.getTracks().forEach(t=>t.stop());
  };},[]);
  async function insertFile(f:File,a=ref.current?.selectionStart ?? latest.current.length,b=ref.current?.selectionEnd ?? a) {
    if(!onInsertAudio)return;
    setInserting(true);
    try {const path=await onInsertAudio(f);if(path && alive.current) {
      const v=latest.current, token='\n[[audio:'+path+']]\n';
      onChange(v.slice(0,a)+token+v.slice(b));
    }}finally{if(alive.current)setInserting(false);}
  }
  async function record() {
    if(recorder.current?.state==='recording'){recorder.current.stop();return;}
    const a=ref.current?.selectionStart ?? latest.current.length,b=ref.current?.selectionEnd ?? a;
    try {
      const native=nativeVoice(120);
      if(native){setInserting(true);const blob=await native;setInserting(false);
        if(blob && alive.current)await insertFile(new File([blob],'voice.m4a',{type:blob.type}),a,b);return;}
      const s=await openStudioMicrophone();if(!alive.current){s.getTracks().forEach(t=>t.stop());return;}
      stream.current=s;const r=studioRecorder(s),chunks:Blob[]=[];recorder.current=r;
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onstop=()=>{s.getTracks().forEach(t=>t.stop());if(timer.current)clearTimeout(timer.current);
        if(!alive.current)return;setRecording(false);
        if(chunks.length){const mime=r.mimeType.split(';')[0],ext=mime==='audio/mp4'?'m4a':mime==='audio/ogg'?'ogg':'webm';
          void insertFile(new File(chunks,'voice.'+ext,{type:mime}),a,b);}
      };
      r.start();setRecording(true);timer.current=setTimeout(()=>{if(r.state==='recording')r.stop();},120000);
    }catch{setInserting(false);stream.current?.getTracks().forEach(t=>t.stop());toast.err('تعذر تشغيل الميكروفون');}
  }
  function wrap(before: string, after: string) {
    const el = ref.current;
    if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    const selected = value.slice(a,b) || 'نص';
    onChange(value.slice(0,a) + before + selected + after + value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a+before.length,a+before.length+selected.length); });
  }
  return <div className="stack"><b>{label}</b><div className="row">
    {([['عريض','**','**'],['مائل','_','_'],['تسطير','__','__'],['عنوان','\n# ','\n'],['قائمة','\n- ','\n']] as const)
      .map(([name,a,b]) => <button key={name} type="button" className="btn sm ghost" onClick={() => wrap(a,b)}>{name}</button>)}
      {onInsertAudio && <label className="btn sm ghost"><Localized text={"إدراج فويس عند المؤشر"} />
        <input hidden type="file" accept="audio/*" disabled={inserting} onChange={async e=>{
          const f=e.target.files?.[0];e.target.value='';if(!f)return;
          await insertFile(f);
        }}/></label>}
      {onInsertAudio && <button type="button" className="btn sm ghost" disabled={inserting} onClick={()=>void record()}>
        {recording?'إيقاف وإدراج التسجيل':'🎙 تسجيل فويس'}</button>}
    </div><textarea ref={ref} className="input" rows={6} value={value} onChange={e => onChange(e.target.value)} />
    <details><summary><Localized text={"معاينة التنسيق"} /></summary><RichText value={value} /></details>
  </div>;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|__[^_]+__|_[^_]+_)/g).map((v,i) =>
    v.startsWith('**') && v.endsWith('**') ? <strong key={i}>{v.slice(2,-2)}</strong> :
    v.startsWith('__') && v.endsWith('__') ? <u key={i}>{v.slice(2,-2)}</u> :
    v.startsWith('_') && v.endsWith('_') ? <em key={i}>{v.slice(1,-1)}</em> : v);
}
export function RichText({ value, attachments=[] }: { value: string; attachments?:Attachment[] }) {
  return <div className="stack" style={{ gap: '.35rem', overflowWrap: 'anywhere' }}>
    {value.split('\n').map((line,i) => {
      const path=line.match(/^\[\[audio:([^\]]+)\]\]$/)?.[1];
      const audio=path && attachments.find(a=>a.type==='audio' && a.path===path);
      return audio ? <LessonAttachment key={i} item={audio}/> : line.startsWith('# ') ? <h3 key={i}>{inline(line.slice(2))}</h3> :
      line.startsWith('- ') ? <div key={i}>• {inline(line.slice(2))}</div> :
      <div key={i} style={{ minHeight: line ? undefined : '.5em' }}>{inline(line)}</div>;})}
  </div>;
}
function LessonAttachment({ item: a }: { item: Attachment }) {
  const [url,setUrl] = useState(a.url || '');
  const [error,setError] = useState(false);
  useEffect(() => {
    let active = true;
    if (a.path) supabase().storage.from('academy-media').createSignedUrl(a.path,3600).then(({data,error}: { data: { signedUrl: string } | null; error: unknown }) => {
      if (active) { setUrl(data?.signedUrl || ''); setError(!!error); }
    });
    return () => { active = false; };
  }, [a.path]);
  return <div className="stack"><small className="muted">{a.label}</small>
    {error ? <p><Localized text={"تعذر تحميل الملف"} /></p> : !url ? <p><Localized text={"جارٍ تحميل الملف…"} /></p> :
      a.type === 'audio' ? <audio controls src={url} style={{ width:'100%' }} /> :
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={a.label || 'صورة الدرس'} style={{ maxWidth:'100%', maxHeight:420, objectFit:'contain', borderRadius:12 }} />}
  </div>;
}
export function LessonAttachments({ items }: { items: Attachment[] }) {
  return <>{items.map((a,i) => <LessonAttachment key={a.path || a.url || i} item={a} />)}</>;
}
