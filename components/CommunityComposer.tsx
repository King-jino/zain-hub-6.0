'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { nativeVoice } from '@/lib/native-recording';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { StickerPackPanel } from './StickerPackPanel';
import type { StickerShape } from './StickerArt';
export { StickerArt, type Sticker } from './StickerArt';
type Person = { id: string; username: string; display_name: string | null };
function Icon({name}:{name:'camera'|'image'|'sticker'|'plus'|'mic'|'send'}) {
  const paths={
    camera:'M3 7h4l2-3h6l2 3h4v13H3z M12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
    image:'M3 4h18v16H3z M4 17l5-5 3 3 4-6 5 7 M8 8h.01',
    sticker:'M4 4h16v10l-6 6H4z M14 20v-6h6 M8 9h.01 M14 9h.01 M8 13c2 3 4 3 6 0',
    plus:'M12 4v16 M4 12h16', mic:'M9 5a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0z M5 11v2a7 7 0 0 0 14 0v-2 M12 20v3',
    send:'M21.6 3.2 2.8 10.5c-1.3.5-1.3 1.2-.2 1.6l4.8 1.5 1.8 5.6c.2.7.1 1 .8 1 .5 0 .8-.3 1-.5l2.4-2.3 4.9 3.6c.9.5 1.5.3 1.7-.9l3.2-15.4c.3-1.4-.5-2-1.6-1.5ZM9.1 13.2l10.7-7c.5-.3.9-.1.5.3l-8.9 8.1-.3 3.2-2-4.6Z'
  };
  return <svg viewBox="0 0 24 24" aria-hidden><path d={paths[name]} fill={name==='send'?'currentColor':'none'} stroke={name==='send'?'none':undefined} fillRule="evenodd"/></svg>;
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
  const [label, setLabel] = useState('');
  const [shape,setShape]=useState<StickerShape>('square');
  const [sellNow,setSellNow]=useState(false), [price,setPrice]=useState(''),[stock,setStock]=useState('1');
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
    const w=512,h=shape==='rectangle'?320:512,ratio=w/h;
    const sw=Math.min(picture.naturalWidth,picture.naturalHeight*ratio)/crop.zoom,sh=sw/ratio;
    const left=(picture.naturalWidth-sw)*(crop.x+1)/2, top=(picture.naturalHeight-sh)*(crop.y+1)/2;
    ctx.clearRect(0,0,w,h);ctx.save();
    if(shape==='circle'){ctx.beginPath();ctx.arc(w/2,h/2,w/2,0,Math.PI*2);ctx.clip();}
    ctx.drawImage(picture,left,top,sw,sh,0,0,w,h);
    if(crop.text.trim()) {
      ctx.font='bold 42px Cairo, sans-serif'; ctx.textAlign='center'; ctx.textBaseline='bottom';
      ctx.lineWidth=7; ctx.strokeStyle='#111827'; ctx.fillStyle='#ffffff';
      ctx.strokeText(crop.text,w/2,h-22,480); ctx.fillText(crop.text,w/2,h-22,480);
    }
    ctx.restore();
  },[picture,crop,panel,shape]);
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
  function loadStickers() { setPanel('stickers'); }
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
    const p=sellNow?Number(price):null;
    if(sellNow && (p===null || !Number.isSafeInteger(p) || p<1 || p>1000000)){error('أدخل سعراً صالحاً');return;}
    const quantity=Number(stock);
    if(sellNow && (!Number.isInteger(quantity) || quantity<1 || quantity>99)){error('الكمية من 1 إلى 99');return;}
    setCreating(true);
    try {
      const output=await new Promise<Blob|null>(resolve => canvas.current!.toBlob(resolve,'image/webp',.88));
      if(!output || output.size>1048576 || !['image/png','image/webp'].includes(output.type)) throw new Error('تعذر تجهيز الملصق ضمن 1 ميغابايت');
      const path = userId + '/' + crypto.randomUUID() + (output.type==='image/png'?'.png':'.webp');
      const { error: e } = await supabase().storage.from('stickers').upload(path, output, { contentType: output.type });
      if (e) throw new Error(e.message);
      await rpc('create_shaped_sticker_v71', { p_label: label.trim(), p_path: path,p_shape:shape,p_price:p,p_stock:quantity });
      setLabel(''); setFile(null); setCrop({zoom:1,x:0,y:0,text:''});setShape('square');setSellNow(false);setPrice('');setStock('1');loadStickers();
    } catch (e: any) { error(e.message); } finally { setCreating(false); }
  }
  return <div className="cc-compose">
    {reply && <div className="cc-reply-bar"><span>↪ {reply}</span><LocalizedButton type="button" onClick={clearReply} aria-label="إلغاء الرد">✕</LocalizedButton></div>}
    {mention!=='__closed' && (people.length > 0 || canMentionAll) && <div className="cc-suggestions">
      {canMentionAll && (!mention || 'الكل'.startsWith(mention) || 'all'.startsWith(mention.toLowerCase())) &&
        <button type="button" onClick={() => choose({id:'all',username:'الكل',display_name:'جميع أعضاء الغرفة'})}>@الكل <small><Localized text={"جميع أعضاء الغرفة"} /></small></button>}
      {people.map(p => <button type="button" key={p.id} onClick={() => choose(p)}>@{p.username} <small>{p.display_name}</small></button>)}</div>}
    {recording && <div className="cc-recording"><span>● جارٍ التسجيل {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,'0')}</span>
      <button type="button" onClick={() => { cancelled.current = true; rec.current?.stop(); }}><Localized text={"إلغاء"} /></button><button type="button" onClick={startVoice}><Localized text={"إيقاف"} /></button></div>}
    {clip && clipUrl && <div className="cc-clip"><audio controls src={clipUrl} /><button type="button" disabled={busy} onClick={() => setClip(null)}><Localized text={"حذف"} /></button>
      <button type="button" className="btn sm" disabled={busy} onClick={async () => { try { await voice(clip); setClip(null); } catch {} }}><Localized text={"إرسال الصوت"} /></button></div>}
    {panel && <div className="cc-sticker-panel">
      <div className="row between"><b>{panel === 'create' ? 'صنع ملصق' : panel==='tools'?'إرفاق':<Localized text={"الملصقات"} />}</b><button type="button" className="iconbtn" onClick={() => setPanel(null)}>✕</button></div>
      {panel==='tools' ? <div className="cc-lobby-actions">
        <label className="btn ghost">▧ صورة<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => { const f=e.target.files?.[0]; if(f) { setPanel(null); setImageViews(0); setPendingImage(f); } e.target.value=''; }} /></label>
        <button type="button" className="btn ghost" onClick={() => void loadStickers()}>☺ ملصق</button>
      </div> : panel === 'stickers' ? <StickerPackPanel busy={busy} onCreate={()=>setPanel('create')}
        send={async id=>{await sticker(id);setPanel(null);}}/> :
        <div className="stack"><LocalizedInput className="input" placeholder="اسم الملصق" maxLength={40} value={label} onChange={e => setLabel(e.target.value)} />
          <div className="sticker-shapes">{([['square','□ مربع'],['rectangle','▭ مستطيل'],['circle','○ دائري']] as const).map(([v,l])=>
            <button type="button" key={v} className={'btn sm '+(shape===v?'':'ghost')} onClick={()=>setShape(v)}>{l}</button>)}</div>
          <input type="file" accept="image/png,image/webp,image/jpeg" onChange={e => {
            const f=e.target.files?.[0]; if(f && (!['image/png','image/webp','image/jpeg'].includes(f.type) || f.size>10485760)) { error('اختر صورة حتى 10 ميغابايت'); return; }
            setFile(f || null);
          }} />
          {file && <><canvas ref={canvas} width={512} height={shape==='rectangle'?320:512}
            className={'cc-crop-preview sticker-crop-'+shape} />
            {([['zoom','تكبير',1,3,.1],['x','أفقي',-1,1,.05],['y','عمودي',-1,1,.05]] as const).map(([key,caption,min,max,step]) =>
              <label key={key} className="row">{caption}<input type="range" min={min} max={max} step={step} value={crop[key]} onChange={e => setCrop({...crop,[key]:Number(e.target.value)})} /></label>)}
            <LocalizedInput className="input" placeholder="عبارة على الملصق (اختياري)" maxLength={24} value={crop.text} onChange={e => setCrop({...crop,text:e.target.value})} /></>}
          {premium && <><label className="row"><input type="checkbox" checked={sellNow} onChange={e=>setSellNow(e.target.checked)}/> <Localized text={"عرضه للبيع بعد الإنشاء"} /></label>
            {sellNow && <><LocalizedInput className="input" type="number" min={1} max={1000000} placeholder="سعر الملصق بالنقاط" value={price} onChange={e=>setPrice(e.target.value)}/>
              <label className="f"><span><Localized text={"عدد النسخ للبيع · 1 إلى 99"} /></span><input className="input" type="number" min={1} max={99} value={stock} onChange={e=>setStock(e.target.value)}/></label></>}</>}
          <button type="button" className="btn" disabled={creating || !picture || !label.trim()} onClick={createSticker}>{sellNow?'إنشاء وعرض للبيع':'حفظ الملصق'}</button></div>}
    </div>}
    {pendingImage && <div className="cc-clip stack"><b>{pendingImage.name}</b>
      <label className="f"><span><Localized text={"عدد مرات المشاهدة لكل عضو"} /></span><select className="input" value={imageViews} onChange={e=>setImageViews(Number(e.target.value))}>
        <option value={0}><Localized text={"دائمة"} /></option><option value={1}><Localized text={"مرة واحدة"} /></option><option value={2}><Localized text={"مرتان"} /></option></select></label>
      <div className="row"><button type="button" className="btn" disabled={busy} onClick={async()=>{try {await image(pendingImage,imageViews);setPendingImage(null);}catch{}}}><Localized text={"إرسال الصورة"} /></button>
        <button type="button" className="btn ghost" onClick={()=>setPendingImage(null)}><Localized text={"إلغاء"} /></button></div></div>}
    <form className="cc-compose-form" dir="ltr" onSubmit={e => { e.preventDefault(); setMention('__closed'); send(); }}>
      <label className="cc-tool cc-camera" title="التقاط صورة" aria-label="التقاط صورة"><Icon name="camera" /><input className="cc-file-input" type="file" accept="image/*" capture="environment" onChange={e => { const f=e.target.files?.[0]; if(f) {setImageViews(0);setPendingImage(f);} e.target.value=''; }} /></label>
      <LocalizedTextarea ref={field} dir="auto" rows={1} maxLength={500} value={text} placeholder="اكتب رسالة…" onChange={e => {
        change(e.target.value,e.target.selectionStart); e.target.style.height='auto'; e.target.style.height=Math.min(e.target.scrollHeight,120)+'px';
      }} onClick={e => change(text,e.currentTarget.selectionStart)} onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault(); if(people.length) choose(people[0]); else { send(); e.currentTarget.style.height='auto'; }
        }
      }} />
      {text.trim() ? <LocalizedButton className="cc-send" disabled={busy} aria-label="إرسال"><Icon name="send" /></LocalizedButton> : <>
       <LocalizedButton type="button" className="cc-tool" aria-label="تسجيل صوتي" title="تسجيل صوتي" disabled={busy || !!clip} onClick={startVoice}><Icon name="mic" /></LocalizedButton>
       <label className="cc-tool cc-gallery" title="صورة من المعرض" aria-label="صورة من المعرض"><Icon name="image"/><input className="cc-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{const f=e.target.files?.[0];if(f){setPanel(null);setImageViews(0);setPendingImage(f);}e.target.value='';}}/></label>
       <LocalizedButton type="button" className="cc-tool" aria-label="الملصقات" title="الملصقات" disabled={busy} onClick={() => panel === 'stickers' ? setPanel(null) : void loadStickers()}><Icon name="sticker" /></LocalizedButton>
       <LocalizedButton type="button" className="cc-tool" aria-label="المزيد" title="المزيد" onClick={() => setPanel(panel==='tools'?null:'tools')}><Icon name="plus" /></LocalizedButton>
      </>}
    </form>
  </div>;
}
