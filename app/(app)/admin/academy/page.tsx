'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from '@/components/Toast';
import { RichEditor, type Attachment } from '@/components/RichLesson';

type Lesson = { id?: string; track: string; position: number; title: string; body: string | null; media_url: string | null; task: string; exp: number; points: number; published: boolean; duration_minutes: number; attachments?: Attachment[]; video_url?: string | null; music_url?: string | null; script?: string | null };
type Hw = { id: string; audio_path: string; storage_bucket: string; media_kind: string; url?: string; note?:string|null;
  media?:{position:number;path:string;kind:string;url?:string}[]; offset_ms: number;
  lessons: { title: string; video_url: string | null; music_url: string | null; script: string | null } | null; profiles: { username: string } | null };
const blank: Lesson = { track: '', position: 1, title: '', body: '', media_url: '', task: '', exp: 30, points: 10, duration_minutes: 15, published: true, attachments: [] };

function HomeworkReview({h,done}:{h:Hw;done:()=>void}) {
  const toast=useToast(); const [stars,setStars]=useState(4), [note,setNote]=useState('');
  async function send(accept:boolean) {
    try { await rpc('review_homework',{p_id:h.id,p_accept:accept,p_stars:stars,p_feedback:note || null}); toast.ok('تم التقييم'); done(); }
    catch(e) { toast.err(e instanceof Error?e.message:'تعذر التقييم'); }
  }
  return <div className="card stack"><b>@{h.profiles?.username} — {h.lessons?.title}</b>
    {h.media?.length ? h.media.map(m=><div className="homework-clip" key={m.position}><b><Localized text={"المقطع"} /> {m.position}</b>
      {m.url ? m.kind==='video'?<video controls playsInline src={m.url} />:<audio controls src={m.url} />:<p className="muted"><Localized text={"تعذر تحميل المقطع"} /></p>}</div>) :
      h.url && (h.media_kind==='video'?<video controls playsInline src={h.url} style={{width:'100%'}} />:<audio controls src={h.url} style={{width:'100%'}} />)}
    {h.note && <p className="muted"><Localized text={"ملاحظات العضو ·"} /> {h.note}</p>}
    <label className="f"><span><Localized text={"التقييم"} /></span><select className="input" value={stars} onChange={e=>setStars(Number(e.target.value))}>
      {[5,4,3,2,1].map(n=><option key={n} value={n}>{n}/5</option>)}</select></label>
    <LocalizedTextarea className="input" placeholder="ملاحظتك" value={note} onChange={e=>setNote(e.target.value)} />
    <div className="row"><button className="btn ok" onClick={()=>send(true)}><Localized text={"قبول"} /></button><button className="btn ghost" onClick={()=>send(false)}><Localized text={"إعادة المحاولة"} /></button></div>
  </div>;
}
export default function AdminAcademy() {
  const toast = useToast();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [pending, setPending] = useState<Hw[]>([]);
  const [f, setF] = useState<Lesson>(blank);
  const [uploading, setUploading] = useState(false);
  const [mailStatus,setMailStatus] = useState<{pending:number; sending:number; sent:number; failed:number} | null>(null);
  const [missingMail,setMissingMail] = useState<string[] | null>(null);
  const loadMail = useCallback(() => { rpc<typeof mailStatus>('admin_academy_mail_status').then(setMailStatus).catch(() => {}); }, []);
  const load = useCallback(async () => {
    const sb = supabase();
    const l = await sb.from('lessons').select('*').order('track').order('position');
    setLessons((l.data as Lesson[]) || []);
    const h = await sb.from('homework').select('id,audio_path,storage_bucket,media_kind,offset_ms,note,homework_media(position,path,kind),lessons(title,video_url,music_url,script),profiles(username)').eq('status', 'pending').order('created_at');
    const rows = (h.data as unknown as Hw[]) || [];
    await Promise.all(rows.map(async (r) => {
      const raw=(r as unknown as {homework_media?:Hw['media']}).homework_media || [];
      r.media=await Promise.all(raw.sort((a,b)=>a.position-b.position).map(async m=>({...m,
        url:(await sb.storage.from('academy-submissions').createSignedUrl(m.path,3600)).data?.signedUrl})));
      if(!r.media.length) r.url=(await sb.storage.from(r.storage_bucket || 'homework').createSignedUrl(r.audio_path,3600)).data?.signedUrl;
    }));
    setPending(rows);
  }, []);
  useEffect(() => { load(); loadMail(); }, [load,loadMail]);
  useEffect(() => { fetch('/api/academy-mail/config').then(r=>r.ok?r.json():null).then(d=>{if(d)setMissingMail(d.missing);}).catch(()=>{}); }, []);

  async function save() {
    if (!f.track.trim() || !f.title.trim() || !f.task.trim()) return toast.err('المسار والعنوان والواجب مطلوبة');
    const { id,track,position,title,body,task,exp,points,duration_minutes,published,attachments,media_url } = f;
    const { error } = await supabase().from('lessons').upsert({ ...(id?{id}:{}),track:track.trim(),position,title,body,task,exp,points,
      duration_minutes,published,attachments,media_url:media_url?.trim() || null });
    if (error) return toast.err(error.message);
    toast.ok('تم الحفظ'); setF(blank); load();
    if (f.published) void dispatchMail();
  }
  async function dispatchMail() {
    try {
      const res = await fetch('/api/academy-mail/dispatch',{method:'POST'});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال البريد');
      if (!data.configured) { toast.err('أكمل إعداد البريد من متغيرات Vercel الموضحة أدناه'); return; }
      if (data.processed) toast.ok(`أُرسل ${data.sent} من ${data.processed} رسالة`);
      loadMail();
    } catch { toast.err('تعذر إرسال البريد حالياً، ستتم إعادة المحاولة لاحقاً'); }
  }
  async function addMedia(file?: File):Promise<Attachment|null> {
    if (!file) return null;
    const type = file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'audio' : null;
    if (!type || file.size > 52428800) {toast.err('اختر صورة أو صوتاً حتى 50 ميغابايت');return null;}
    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g,'') || (type === 'image' ? 'png' : 'webm');
      const key = `${crypto.randomUUID()}.${ext}`;
      const bucket = supabase().storage.from('academy-media');
      const { error } = await bucket.upload(key,file,{contentType:file.type});
      if (error) throw new Error(error.message);
      const attachment:Attachment={type,path:key,label:file.name};
      setF(old => ({...old,attachments:[...(old.attachments || []),attachment]}));
      toast.ok('تم رفع الملف');
      return attachment;
    } catch(e) { toast.err(e instanceof Error ? e.message : 'تعذر الرفع');return null; }
    finally { setUploading(false); }
  }
  const text = (k: 'track' | 'title' | 'media_url', label: string) => <label className="f"><span>{label}</span><input className="input" value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  const area = (k: 'body' | 'task', label: string) => <RichEditor label={label} value={f[k] || ''} onChange={v => setF(old => ({...old,[k]:v}))}
    onInsertAudio={k==='body'?async f=>(await addMedia(f))?.path || null:undefined}/>;
  const number = (k: 'position' | 'exp' | 'points' | 'duration_minutes', label: string) => <label className="f"><span>{label}</span><input className="input" type="number" min={k==='duration_minutes'?1:0} max={k==='duration_minutes'?1440:undefined} value={f[k]} onChange={(e) => setF({ ...f, [k]: Math.max(k==='duration_minutes'?1:0, Math.floor(Number(e.target.value) || 0)) })} /></label>;
  return (
    <div className="stack">
      <section className="card stack"><b><Localized text={"📧 إشعارات البريد"} /></b>
        {missingMail && missingMail.length>0 && <div className="stack">
          <p className="badge warn"><Localized text={"إعداد البريد غير مكتمل. الرسائل المعلقة محفوظة."} /></p>
          <p className="muted"><Localized text={"أضف المتغيرات التالية في Vercel ثم أعد النشر."} /></p>
          <ul dir="ltr">{missingMail.map(n=><li key={n}>{n}</li>)}</ul>
        </div>}
        {mailStatus && <p><Localized text={"أُرسل"} /> {mailStatus.sent} <Localized text={"· معلق"} /> {mailStatus.pending} <Localized text={"· جارٍ"} /> {mailStatus.sending} <Localized text={"· فشل"} /> {mailStatus.failed}</p>}
        <button className="btn ghost" onClick={dispatchMail}><Localized text={"إرسال إشعارات البريد المعلقة"} /></button>
        {!!mailStatus?.failed && <button className="btn ghost" onClick={async () => {
          try { await rpc('admin_retry_academy_mail'); loadMail(); toast.ok('أُعيدت الرسائل الفاشلة للطابور'); }
          catch { toast.err('تعذرت إعادة المحاولة'); }
        }}><Localized text={"إعادة محاولة الرسائل الفاشلة"} /></button>}
      </section>
      <h2>🎧 واجبات بانتظار التقييم ({pending.length})</h2>
      {pending.map(h => <HomeworkReview key={h.id} h={h} done={load} />)}
      <section className="card stack"><h2>{f.id ? 'تعديل درس' : <Localized text={"درس جديد"} />}</h2>
        {text('track', 'المسار')}{number('position', 'ترتيب الدرس')}{text('title', 'العنوان')}{text('media_url', 'رابط الفيديو أو الصوت (https)')}
        {number('duration_minutes','المدة المقدرة بالدقائق')}
        {area('body', 'الشرح')}{area('task', 'الواجب / النص المطلوب أداؤه')}{number('exp', 'EXP')}{number('points', 'النقاط')}
        <label className="f"><span><Localized text={"إضافة صورة أو ملف صوتي للدرس"} /></span><input className="input" type="file" accept="image/*,audio/*" disabled={uploading}
          onChange={e => { void addMedia(e.target.files?.[0]); e.target.value=''; }} /></label>
        {(f.attachments || []).map((a,i) => <div className="row" key={a.path || a.url || i}><span className="grow">{a.label}</span>
          <button className="btn sm ghost" onClick={() => setF(old => ({...old,attachments:old.attachments?.filter((_,j) => j !== i)}))}><Localized text={"إزالة من الدرس"} /></button></div>)}
        <label className="row"><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> <Localized text={"منشور"} /></label>
        <button className="btn" disabled={uploading} onClick={save}><Localized text={"حفظ"} /></button>{f.id && <button className="btn ghost" onClick={() => setF(blank)}><Localized text={"إلغاء"} /></button>}
      </section>
      {lessons.map((l) => <div key={l.id} className="list-row"><span className="grow">{l.track} · {l.position}. {l.title}</span><button className="btn sm ghost" onClick={() => setF(l)}><Localized text={"تعديل"} /></button></div>)}
    </div>
  );
}
