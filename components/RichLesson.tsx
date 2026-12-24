'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase/client';

export type Attachment = { type: 'image' | 'audio'; path?: string; url?: string; label: string };
export function RichEditor({ value, onChange, label }: { value: string; onChange: (s: string) => void; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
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
    </div><textarea ref={ref} className="input" rows={6} value={value} onChange={e => onChange(e.target.value)} />
    <details><summary>معاينة التنسيق</summary><RichText value={value} /></details>
  </div>;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|__[^_]+__|_[^_]+_)/g).map((v,i) =>
    v.startsWith('**') && v.endsWith('**') ? <strong key={i}>{v.slice(2,-2)}</strong> :
    v.startsWith('__') && v.endsWith('__') ? <u key={i}>{v.slice(2,-2)}</u> :
    v.startsWith('_') && v.endsWith('_') ? <em key={i}>{v.slice(1,-1)}</em> : v);
}
export function RichText({ value }: { value: string }) {
  return <div className="stack" style={{ gap: '.35rem', overflowWrap: 'anywhere' }}>
    {value.split('\n').map((line,i) => line.startsWith('# ') ? <h3 key={i}>{inline(line.slice(2))}</h3> :
      line.startsWith('- ') ? <div key={i}>• {inline(line.slice(2))}</div> :
      <div key={i} style={{ minHeight: line ? undefined : '.5em' }}>{inline(line)}</div>)}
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
    {error ? <p>تعذر تحميل الملف</p> : !url ? <p>جارٍ تحميل الملف…</p> :
      a.type === 'audio' ? <audio controls src={url} style={{ width:'100%' }} /> :
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={a.label || 'صورة الدرس'} style={{ maxWidth:'100%', maxHeight:420, objectFit:'contain', borderRadius:12 }} />}
  </div>;
}
export function LessonAttachments({ items }: { items: Attachment[] }) {
  return <>{items.map((a,i) => <LessonAttachment key={a.path || a.url || i} item={a} />)}</>;
}
