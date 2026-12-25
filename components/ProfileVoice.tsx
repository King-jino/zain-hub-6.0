'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

export function ProfileVoiceSettings({userId,path,enabled,onSaved}:{userId:string;path?:string|null;enabled?:boolean;onSaved:()=>Promise<void>}){
 const toast=useToast();
 const [file,setFile]=useState<Blob|null>(null),[recording,setRecording]=useState(false),[busy,setBusy]=useState(false);
 const [auto,setAuto]=useState(!!enabled),[preview,setPreview]=useState('');
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;if(timer.current)clearTimeout(timer.current);
  if(recorder.current?.state==='recording'){recorder.current.onstop=null;recorder.current.stop();}stream.current?.getTracks().forEach(t=>t.stop());};},[]);
 useEffect(()=>{if(!file){setPreview('');return;}const u=URL.createObjectURL(file);setPreview(u);return ()=>URL.revokeObjectURL(u);},[file]);
 async function choose(f?:File){
  if(!f)return;
  const mime=f.type.split(';')[0];
  if(!['audio/webm','audio/mp4','audio/ogg'].includes(mime)||f.size>3145728){toast.err('اختر WebM أو M4A أو OGG حتى 3 ميغابايت');return;}
  const u=URL.createObjectURL(f),a=new Audio(u);
  try{
   await new Promise<void>((resolve,reject)=>{const t=setTimeout(()=>reject(new Error('تعذر قراءة مدة الصوت')),8000);
    a.onloadedmetadata=()=>{clearTimeout(t);resolve();};a.onerror=()=>{clearTimeout(t);reject(new Error('ملف غير صالح'));};});
   if(!Number.isFinite(a.duration)||a.duration>30||a.duration<=0)throw new Error('مدة الصوت يجب ألا تتجاوز 30 ثانية');
   setFile(f);setAuto(true);
  }catch(e:any){toast.err(e.message);}finally{URL.revokeObjectURL(u);}
 }
 async function record(){
  if(recording){recorder.current?.stop();return;}
  try{
   const mic=await navigator.mediaDevices.getUserMedia({audio:true});stream.current=mic;
   if(!alive.current){mic.getTracks().forEach(t=>t.stop());return;}
   const mime=['audio/webm','audio/mp4','audio/ogg'].find(m=>MediaRecorder.isTypeSupported(m));
   if(!mime)throw new Error('التسجيل غير مدعوم في هذا المتصفح');
   const r=new MediaRecorder(mic,{mimeType:mime}),parts:Blob[]=[];recorder.current=r;
   r.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
   r.onstop=()=>{if(timer.current)clearTimeout(timer.current);mic.getTracks().forEach(t=>t.stop());
    if(alive.current){setRecording(false);if(parts.length){setFile(new Blob(parts,{type:mime}));setAuto(true);}}};
   r.start();setRecording(true);timer.current=setTimeout(()=>{if(r.state==='recording')r.stop();},30000);
  }catch(e:any){stream.current?.getTracks().forEach(t=>t.stop());toast.err(e.message||'تعذر تشغيل الميكروفون');}
 }
 async function save(remove=false){
  setBusy(true);
  try{
   let next=remove?null:path||null;
   if(file&&!remove){
    const mime=file.type.split(';')[0],ext=({'audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg'} as Record<string,string>)[mime];
    next=userId+'/'+crypto.randomUUID()+'.'+ext;
    const {error}=await supabase().storage.from('chat').upload(next,file,{contentType:mime});if(error)throw error;
   }
   await rpc('save_profile_voice',{p_path:next,p_enabled:!remove&&auto});
   setFile(null);if(remove)setAuto(false);await onSaved();toast.ok('تم حفظ إعدادات صوت السيرة');
  }catch(e:any){toast.err(e.message||'تعذر الحفظ');}finally{setBusy(false);}
 }
 return <section className="stack"><h3>صوت السيرة الشخصية</h3><p className="muted">سجّل أو ارفع مقطعاً حتى 30 ثانية.</p>
 <div className="row"><button className="btn ghost" disabled={busy} onClick={()=>void record()}>{recording?'إيقاف التسجيل':'🎙 تسجيل صوت'}</button>
 <label className="btn ghost">رفع ملف<input hidden type="file" accept="audio/webm,audio/mp4,audio/ogg" disabled={busy||recording}
 onChange={e=>{void choose(e.target.files?.[0]);e.target.value='';}}/></label></div>
 {preview?<audio controls src={preview}/>:path&&<audio controls src={supabase().storage.from('chat').getPublicUrl(path).data.publicUrl}/>}
 <label className="row"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> تشغيل تلقائي عند زيارة البروفايل</label>
 <div className="row"><button className="btn" disabled={busy||recording||(!path&&!file)} onClick={()=>void save()}>حفظ الصوت</button>
 {path&&<button className="btn ghost" disabled={busy||recording} onClick={()=>void save(true)}>إزالة الصوت</button>}</div>
 </section>;
}
export function ProfileVoicePlayer({path,enabled}:{path?:string|null;enabled?:boolean}){
 const audio=useRef<HTMLAudioElement>(null);
 const [blocked,setBlocked]=useState(false);
 useEffect(()=>{
  const a=audio.current;if(!a||!enabled)return;
  let mute=false;try{mute=localStorage.getItem('profile-voice-muted')==='1';}catch{}
  if(!mute)void a.play().catch(()=>setBlocked(true));
  return ()=>{a.pause();};
 },[path,enabled]);
 if(!path)return null;
 const url=supabase().storage.from('chat').getPublicUrl(path).data.publicUrl;
 return <div className="profile-voice-player"><small>🎙 صوت السيرة</small><audio ref={audio} controls preload="none" src={url} onPlay={()=>setBlocked(false)}/>
 {blocked&&<small>اضغط تشغيل للاستماع إلى صوت السيرة.</small>}</div>;
}
