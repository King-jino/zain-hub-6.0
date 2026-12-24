'use client';
import { useEffect, useRef, useState } from 'react';
import { Modal } from './Ui';
import { useToast } from './Toast';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { nativeVoice } from '@/lib/native-recording';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
export const NOTE_COLORS=['blue','violet','gold','mint','rose','sunset'] as const;
export function ChatNoteEditor({userId,initial,onClose,onSaved}:{userId:string;initial?:{body:string;color?:string;audio_url?:string|null};onClose:()=>void;onSaved:()=>void}) {
  const toast=useToast();
  const [body,setBody]=useState(initial?.body || ''), [color,setColor]=useState(initial?.color || 'blue');
  const [existing,setExisting]=useState(initial?.audio_url || null), [clip,setClip]=useState<Blob|null>(null), [url,setUrl]=useState('');
  const [recording,setRecording]=useState(false), [seconds,setSeconds]=useState(0), [busy,setBusy]=useState(false);
  const recorder=useRef<MediaRecorder|null>(null), stream=useRef<MediaStream|null>(null), cancelled=useRef(false);
  useEffect(() => () => { cancelled.current=true; if(recorder.current?.state==='recording') recorder.current.stop(); stream.current?.getTracks().forEach(t => t.stop()); },[]);
  useEffect(() => { if(!clip) { setUrl(''); return; } const u=URL.createObjectURL(clip); setUrl(u); return () => URL.revokeObjectURL(u); },[clip]);
  useEffect(() => { if(!recording) return; const t=setInterval(() => setSeconds(s => s+1),1000); return () => clearInterval(t); },[recording]);
  useEffect(() => { if(seconds>=30 && recorder.current?.state==='recording') recorder.current.stop(); },[seconds]);
  async function record() {
    if(recorder.current?.state==='recording') { recorder.current.stop(); return; }
    try {
      const native = nativeVoice(30);
      if (native) { const audio = await native; if (audio) { setClip(audio); setExisting(null); } return; }
      const s=await openStudioMicrophone(); stream.current=s; const r=studioRecorder(s), chunks:Blob[]=[]; cancelled.current=false;
      r.ondataavailable=e => { if(e.data.size) chunks.push(e.data); };
      r.onstop=() => { s.getTracks().forEach(t => t.stop()); stream.current=null; setRecording(false);
        if(!cancelled.current && chunks.length) { setClip(new Blob(chunks,{type:r.mimeType.split(';')[0]})); setExisting(null); } };
      recorder.current=r; r.start(); setSeconds(0); setRecording(true);
    } catch { stream.current?.getTracks().forEach(t => t.stop()); toast.err('تعذر تشغيل الميكروفون'); }
  }
  async function save(remove=false) {
    setBusy(true);
    try {
      let audio=remove?null:existing;
      if(clip && !remove) {
        const mime=clip.type, ext:Record<string,string>={'audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg'};
        if(!ext[mime] || clip.size>3145728) throw new Error('صيغة الصوت غير مدعومة');
        const path=userId+'/'+crypto.randomUUID()+'.'+ext[mime];
        const {error}=await supabase().storage.from('chat').upload(path,clip,{contentType:mime});
        if(error) throw new Error(error.message);
        audio=supabase().storage.from('chat').getPublicUrl(path).data.publicUrl;
      }
      await rpc('publish_chat_note',{p_body:remove?'':body,p_color:color,p_audio:audio});
      toast.ok(remove?'تم حذف النوت':'تم نشر النوت'); onSaved(); onClose();
    } catch(e:any) { toast.err(e.message); } finally { setBusy(false); }
  }
  return <Modal title="نوت لمدة 24 ساعة" onClose={onClose}>
    <textarea className="input" maxLength={80} value={body} placeholder="بماذا تفكر؟" onChange={e => setBody(e.target.value)} />
    <div className="cg-colors">{NOTE_COLORS.map(c => <button key={c} className={'note-color-'+c+(color===c?' selected':'')} aria-label={c} onClick={() => setColor(c)} />)}</div>
    {(url || existing) && <div className="row"><audio controls src={url || existing || ''} /><button className="btn sm ghost" onClick={() => { setClip(null); setExisting(null); }}>حذف الصوت</button></div>}
    <button className="btn ghost" disabled={busy} onClick={record}>{recording?'■ إيقاف '+seconds+'ث':'🎙 تسجيل نوت صوتية حتى 30 ثانية'}</button>
    <button className="btn" disabled={busy || recording || (!body.trim() && !clip && !existing)} onClick={() => save()}>نشر</button>
    <button className="btn ghost" disabled={busy || recording} onClick={() => save(true)}>حذف النوت</button>
  </Modal>;
}
