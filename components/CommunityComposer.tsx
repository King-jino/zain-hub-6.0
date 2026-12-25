'use client';
import { useEffect, useRef, useState } from 'react';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { nativeVoice } from '@/lib/native-recording';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';

export type Sticker = { id: string; label: string; emoji: string | null; object_path: string | null; premium: boolean; owner_id?:string|null };
export function StickerArt({ sticker }: { sticker: Sticker }) {
  return sticker.emoji ? <span className="cc-emoji">{sticker.emoji}</span> :
    sticker.object_path ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="cc-sticker-img" alt={sticker.label} src={supabase().storage.from('stickers').getPublicUrl(sticker.object_path).data.publicUrl} /> : null;
}
type Person = { id: string; username: string; display_name: string | null };
function Icon({name}:{name:'camera'|'image'|'sticker'|'plus'|'mic'|'send'}) {
  const paths={
    camera:'M3 7h4l2-3h6l2 3h4v13H3z M12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
    image:'M3 4h18v16H3z M4 17l5-5 3 3 4-6 5 7 M8 8h.01',
    sticker:'M4 4h16v10l-6 6H4z M14 20v-6h6 M8 9h.01 M14 9h.01 M8 13c2 3 4 3 6 0',
    plus:'M12 4v16 M4 12h16', mic:'M9 5a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0z M5 11v2a7 7 0 0 0 14 0v-2 M12 20v3',
    send:'M3 3l19 9-19 9 4-9z M7 12h15'
  };
  return <svg viewBox="0 0 24 24" aria-hidden><path d={paths[name]} /></svg>;
}
export function CommunityComposer({ userId, text, setText, busy, reply, clearReply, send, image, voice, sticker, error, premium, canMentionAll, mentionRequest }: {
  userId: string; text: string; setText: (s: string) => void; busy: boolean; reply: string | null; clearReply: () => void;
  send: () => void; image: (f: File, views?:number) => Promise<void>; voice: (f: Blob) => Promise<void>;
  sticker: (id: string) => Promise<void>; error: (s: string) => void; premium: boolean;
  canMentionAll: boolean; mentionRequest: {name:string;id:number}|null;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const cancelled = useRef(false);
  const [recording, setRecording] = useState(false);
  const [pendingImage,setPendingImage]=useState<File|null>(null);
  const [imageViews,setImageViews]=useState(0);
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState<Blob | null>(null);
  const [clipUrl, setClipUrl] = useState('');
  const [panel, setPanel] = useState<'stickers' | 'create' | 'tools' | null>(null);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [label, setLabel] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const [picture,setPicture]=useState<HTMLImageElement|null>(null);
  const [crop,setCrop]=useState({zoom:1,x:0,y:0,text:''});
  const [creating, setCreating] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [mention, setMention] = useState('__closed');
  const [caret, setCaret] = useState(0);
  const appliedMention=useRef(0);
  useEffect(() => {
    if(!mentionRequest || appliedMention.current===mentionRequest.id) return;
    appliedMention.current=mentionRequest.id;
    const next=(text+(text && !text.endsWith(' ')?' ':'')+'@'+mentionRequest.name+' ').slice(0,500);
    setText(next); setMention('__closed'); setPeople([]);
    requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(next.length,next.length); });
  },[mentionRequest]); // Apply each avatar gesture once.
  useEffect(() => () => { cancelled.current = true; if (rec.current?.state === 'recording') rec.current.stop(); stream.current?.getTracks().forEach(t => t.stop()); }, []);
  useEffect(() => {
    if (!clip) { setClipUrl(''); return; }
    const url = URL.createObjectURL(clip); setClipUrl(url); return () => URL.revokeObjectURL(url);
  }, [clip]);
  useEffect(() => {
    setPicture(null);
    if(!file) return;
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=() => setPicture(img);
    img.onerror=() => error('تعذر قراءة الصورة');
    img.src=url;
    return () => { img.onload=null; img.onerror=null; URL.revokeObjectURL(url); };
  },[file,error]);
  useEffect(() => {
    const ctx=canvas.current?.getContext('2d');
    if(!ctx || !picture) return;
    const side=Math.min(picture.naturalWidth,picture.naturalHeight)/crop.zoom;
    const left=(picture.naturalWidth-side)*(crop.x+1)/2, top=(picture.naturalHeight-side)*(crop.y+1)/2;
    ctx.clearRect(0,0,512,512); ctx.drawImage(picture,left,top,side,side,0,0,512,512);
    if(crop.text.trim()) {
      ctx.font='bold 42px Cairo, sans-serif'; ctx.textAlign='center'; ctx.textBaseline='bottom';
      ctx.lineWidth=7; ctx.strokeStyle='#111827'; ctx.fillStyle='#ffffff';
      ctx.strokeText(crop.text,256,490,480); ctx.fillText(crop.text,256,490,480);
    }
  },[picture,crop,panel]);
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds(s => s + 1), 1000); return () => clearInterval(t);
  }, [recording]);
  useEffect(() => { if (seconds >= 120 && rec.current?.state === 'recording') rec.current.stop(); }, [seconds]);
  useEffect(() => {
    let live = true;
    if (mention==='__closed') { setPeople([]); return; }
    const t = setTimeout(async () => {
      const { data } = await supabase().from('profiles').select('id,username,display_name').eq('banned', false).ilike('username', mention.replace(/[%_\\]/g, '\\$&') + '%').limit(6);
      if (live) setPeople((data || []) as Person[]);
    }, 180);
    return () => { live = false; clearTimeout(t); };
  }, [mention]);
  async function loadStickers() {
    setPanel('stickers');
    try { setStickers(await rpc<Sticker[]>('my_chat_stickers')); } catch(e:any) { error(e.message); }
  }
  function change(value: string, pos: number) {
    setText(value); setCaret(pos);
    const match = value.slice(0, pos).match(/(?:^|\s)@([a-zA-Z0-9_\u0600-\u06FF]{0,30})$/);
    setMention(match ? match[1] : '__closed');
  }
  function choose(p: Person) {
    const start = text.slice(0, caret).lastIndexOf('@');
    const next = text.slice(0, start) + '@' + p.username + ' ' + text.slice(caret);
    const pos = start + p.username.length + 2;
    setText(next.slice(0, 500)); setMention('__closed'); setPeople([]);
    requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(pos, pos); });
  }
  async function startVoice() {
    if (rec.current?.state === 'recording') { rec.current.stop(); return; }
    try {
      setPanel(null); setClip(null); cancelled.current = false;
      const native = nativeVoice(120);
      if (native) { const audio = await native; if (audio && !cancelled.current) setClip(audio); return; }
      const s = await openStudioMicrophone(); stream.current = s;
      const r = studioRecorder(s); const chunks: Blob[] = [];
      r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        s.getTracks().forEach(t => t.stop()); stream.current = null; setRecording(false);
        if (!cancelled.current && chunks.length) setClip(new Blob(chunks, { type: r.mimeType.split(';')[0] }));
      };
      rec.current = r; r.start(); setSeconds(0); setRecording(true);
    } catch { stream.current?.getTracks().forEach(t => t.stop()); error('تعذر تشغيل الميكروفون. تحقق من إذن التسجيل واتصال HTTPS.'); }
  }
  async function createSticker() {
    if (!picture || !canvas.current || !label.trim()) return;
    setCreating(true);
    try {
      const output=await new Promise<Blob|null>(resolve => canvas.current!.toBlob(resolve,'image/webp',.88));
      if(!output || output.size>1048576 || !['image/png','image/webp'].includes(output.type)) throw new Error('تعذر تجهيز الملصق ضمن 1 ميغابايت');
      const path = userId + '/' + crypto.randomUUID() + (output.type==='image/png'?'.png':'.webp');
      const { error: e } = await supabase().storage.from('stickers').upload(path, output, { contentType: output.type });
      if (e) throw new Error(e.message);
      await rpc('create_chat_sticker', { p_label: label.trim(), p_path: path });
      setLabel(''); setFile(null); setCrop({zoom:1,x:0,y:0,text:''}); await loadStickers();
    } catch (e: any) { error(e.message); } finally { setCreating(false); }
  }
  return <div className="cc-compose">
    {reply && <div className="cc-reply-bar"><span>↪ {reply}</span><button type="button" onClick={clearReply} aria-label="إلغاء الرد">✕</button></div>}
    {mention!=='__closed' && (people.length > 0 || canMentionAll) && <div className="cc-suggestions">
      {canMentionAll && (!mention || 'الكل'.startsWith(mention) || 'all'.startsWith(mention.toLowerCase())) &&
        <button type="button" onClick={() => choose({id:'all',username:'الكل',display_name:'جميع أعضاء الغرفة'})}>@الكل <small>جميع أعضاء الغرفة</small></button>}
      {people.map(p => <button type="button" key={p.id} onClick={() => choose(p)}>@{p.username} <small>{p.display_name}</small></button>)}</div>}
    {recording && <div className="cc-recording"><span>● جارٍ التسجيل {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,'0')}</span>
      <button type="button" onClick={() => { cancelled.current = true; rec.current?.stop(); }}>إلغاء</button><button type="button" onClick={startVoice}>إيقاف</button></div>}
    {clip && clipUrl && <div className="cc-clip"><audio controls src={clipUrl} /><button type="button" disabled={busy} onClick={() => setClip(null)}>حذف</button>
      <button type="button" className="btn sm" disabled={busy} onClick={async () => { try { await voice(clip); setClip(null); } catch {} }}>إرسال الصوت</button></div>}
    {panel && <div className="cc-sticker-panel">
      <div className="row between"><b>{panel === 'create' ? 'صنع ملصق' : panel==='tools'?'إرفاق':'الملصقات'}</b><button type="button" className="iconbtn" onClick={() => setPanel(null)}>✕</button></div>
      {panel==='tools' ? <div className="cc-lobby-actions">
        <label className="btn ghost">▧ صورة<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => { const f=e.target.files?.[0]; if(f) { setPanel(null); setImageViews(0); setPendingImage(f); } e.target.value=''; }} /></label>
        <button type="button" className="btn ghost" onClick={() => void loadStickers()}>☺ ملصق</button>
      </div> : panel === 'stickers' ? <><div className="cc-sticker-grid">{stickers.map(s => <button type="button" key={s.id} title={s.label} disabled={busy || (s.premium && !premium)}
        onClick={async () => { try { await sticker(s.id); setPanel(null); } catch {} }}><StickerArt sticker={s} /><small>{s.premium ? '👑 ' : ''}{s.label}</small></button>)}</div>
        <button type="button" className="btn sm ghost" onClick={() => setPanel('create')}>＋ صنع ملصق</button></> :
        <div className="stack"><input className="input" placeholder="اسم الملصق" maxLength={40} value={label} onChange={e => setLabel(e.target.value)} />
          <input type="file" accept="image/png,image/webp,image/jpeg" onChange={e => {
            const f=e.target.files?.[0]; if(f && (!['image/png','image/webp','image/jpeg'].includes(f.type) || f.size>10485760)) { error('اختر صورة حتى 10 ميغابايت'); return; }
            setFile(f || null);
          }} />
          {file && <><canvas ref={canvas} width={512} height={512} className="cc-crop-preview" />
            {([['zoom','تكبير',1,3,.1],['x','أفقي',-1,1,.05],['y','عمودي',-1,1,.05]] as const).map(([key,caption,min,max,step]) =>
              <label key={key} className="row">{caption}<input type="range" min={min} max={max} step={step} value={crop[key]} onChange={e => setCrop({...crop,[key]:Number(e.target.value)})} /></label>)}
            <input className="input" placeholder="عبارة على الملصق (اختياري)" maxLength={24} value={crop.text} onChange={e => setCrop({...crop,text:e.target.value})} /></>}
          <button type="button" className="btn" disabled={creating || !picture || !label.trim()} onClick={createSticker}>حفظ الملصق</button></div>}
    </div>}
    {pendingImage && <div className="cc-clip stack"><b>{pendingImage.name}</b>
      <label className="f"><span>عدد مرات المشاهدة لكل عضو</span><select className="input" value={imageViews} onChange={e=>setImageViews(Number(e.target.value))}>
        <option value={0}>دائمة</option><option value={1}>مرة واحدة</option><option value={2}>مرتان</option></select></label>
      <div className="row"><button type="button" className="btn" disabled={busy} onClick={async()=>{try {await image(pendingImage,imageViews);setPendingImage(null);}catch{}}}>إرسال الصورة</button>
        <button type="button" className="btn ghost" onClick={()=>setPendingImage(null)}>إلغاء</button></div></div>}
    <form className="cc-compose-form" onSubmit={e => { e.preventDefault(); setMention('__closed'); send(); }}>
      <label className="cc-tool cc-camera" title="التقاط صورة"><Icon name="camera" /><input type="file" hidden accept="image/*" capture="environment" onChange={e => { const f=e.target.files?.[0]; if(f) {setImageViews(0);setPendingImage(f);} e.target.value=''; }} /></label>
      <textarea ref={field} rows={1} maxLength={500} value={text} placeholder="اكتب رسالة…" onChange={e => {
        change(e.target.value,e.target.selectionStart); e.target.style.height='auto'; e.target.style.height=Math.min(e.target.scrollHeight,120)+'px';
      }} onClick={e => change(text,e.currentTarget.selectionStart)} onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault(); if(people.length) choose(people[0]); else { send(); e.currentTarget.style.height='auto'; }
        }
      }} />
      <button type="button" className="cc-tool" aria-label="تسجيل صوتي" disabled={busy || !!clip} onClick={startVoice}><Icon name="mic" /></button>
      <button type="button" className="cc-tool" aria-label="الملصقات" disabled={busy} onClick={() => panel === 'stickers' ? setPanel(null) : void loadStickers()}><Icon name="sticker" /></button>
      {text.trim() ? <button className="cc-send" disabled={busy} aria-label="إرسال"><Icon name="send" /></button> :
        <button type="button" className="cc-tool" aria-label="المزيد" onClick={() => setPanel(panel==='tools'?null:'tools')}><Icon name="plus" /></button>}
    </form>
  </div>;
}
