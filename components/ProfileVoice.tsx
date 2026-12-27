'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { nativeVoice } from '@/lib/native-recording';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { useToast } from './Toast';

const formats:Record<string,string>={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav',
 'audio/mp4':'m4a','audio/x-m4a':'m4a','audio/ogg':'ogg','audio/webm':'webm','audio/aac':'aac'};
const canonical:Record<string,string>={mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',ogg:'audio/ogg',webm:'audio/webm',aac:'audio/aac'};
export function audioFormat(file:File) {
 const ext=file.name.split('.').pop()?.toLowerCase()||'';
 const format=formats[file.type.split(';')[0]] || (['','application/octet-stream','video/mp4'].includes(file.type)?ext:'');
 return format&&canonical[format]?{ext:format,mime:canonical[format]}:null;
}
async function durationOf(blob:Blob):Promise<number>{
 const url=URL.createObjectURL(blob);
 try {
  const duration=await new Promise<number>((resolve,reject)=>{
   const a=new Audio(),timer=setTimeout(()=>{a.removeAttribute('src');a.load();reject(new Error('تعذر قراءة مدة الملف'));},8000);
   a.onloadedmetadata=()=>{clearTimeout(timer);const d=a.duration;a.removeAttribute('src');a.load();resolve(d);};
   a.onerror=()=>{clearTimeout(timer);reject(new Error('تعذر قراءة ملف الصوت'));};a.src=url;
  });
  if(Number.isFinite(duration)&&duration>0)return duration;
  const ctx=new AudioContext();
  try{return (await ctx.decodeAudioData(await blob.arrayBuffer())).duration;}finally{await ctx.close();}
 }finally{URL.revokeObjectURL(url);}
}
export function ProfileVoiceSettings({userId,path,enabled,onSaved}:{userId:string;path?:string|null;enabled?:boolean;onSaved:()=>Promise<void>}){
 const toast=useToast();
 const [file,setFile]=useState<Blob|null>(null),[format,setFormat]=useState(''),[recording,setRecording]=useState(false);
 const [busy,setBusy]=useState(false),[starting,setStarting]=useState(false),[auto,setAuto]=useState(!!enabled),[preview,setPreview]=useState('');
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;if(timer.current)clearTimeout(timer.current);
  if(recorder.current?.state==='recording'){recorder.current.onstop=null;recorder.current.stop();}
  stream.current?.getTracks().forEach(t=>t.stop());};},[]);
 useEffect(()=>{if(!file){setPreview('');return;}const u=URL.createObjectURL(file);setPreview(u);return ()=>URL.revokeObjectURL(u);},[file]);
 async function choose(f?:File){
  if(!f)return;
  const fmt=audioFormat(f);
  if(!fmt||!f.size||f.size>3145728){toast.err('اختر ملفاً صوتياً مدعوماً حتى 3 ميغابايت');return;}
  setStarting(true);
  try{
   const blob=new Blob([f],{type:fmt.mime}),duration=await durationOf(blob);
   if(!Number.isFinite(duration)||duration<=0||duration>30.5)throw new Error('مدة الصوت يجب ألا تتجاوز 30 ثانية');
   if(alive.current){setFile(blob);setFormat(fmt.ext);setAuto(true);}
  }catch(e:any){toast.err(e.message||'تعذر قراءة الصوت');}finally{if(alive.current)setStarting(false);}
 }
 async function record(){
  if(recorder.current?.state==='recording'){recorder.current.stop();return;}
  if(starting||recording)return;
  setStarting(true);
  try{
   const native=nativeVoice(30);
   if(native){
    setRecording(true);const blob=await native;
    if(blob&&alive.current){setFile(blob);setFormat('m4a');setAuto(true);}return;
   }
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('التسجيل يحتاج اتصال HTTPS ومتصفحاً يدعم الميكروفون');
   const mic=await openStudioMicrophone();stream.current=mic;
   if(!alive.current){mic.getTracks().forEach(t=>t.stop());return;}
   const r=studioRecorder(mic),parts:Blob[]=[];recorder.current=r;
   r.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
   r.onstop=()=>{if(timer.current)clearTimeout(timer.current);mic.getTracks().forEach(t=>t.stop());
    if(!alive.current)return;setRecording(false);
    const mime=r.mimeType.split(';')[0],ext=formats[mime];
    if(parts.length&&ext){setFile(new Blob(parts,{type:canonical[ext]}));setFormat(ext);setAuto(true);}
    else toast.err('لم يتم التقاط صوت. أعد المحاولة.');
   };
   r.start();setRecording(true);timer.current=setTimeout(()=>{if(r.state==='recording')r.stop();},30000);
  }catch(e:any){stream.current?.getTracks().forEach(t=>t.stop());toast.err(e.name==='NotAllowedError'?'اسمح باستخدام الميكروفون من إعدادات المتصفح أو التطبيق':e.message||'تعذر تشغيل الميكروفون');}
  finally{if(alive.current){setStarting(false);if(!recorder.current||recorder.current.state!=='recording')setRecording(false);}}
 }
 async function save(remove=false){
  setBusy(true);
  try{
   let next=remove?null:path||null;
   if(file&&!remove){
    next=userId+'/'+crypto.randomUUID()+'.'+format;
    const {error}=await supabase().storage.from('chat').upload(next,file,{contentType:canonical[format]});if(error)throw error;
   }
   await rpc('save_profile_voice',{p_path:next,p_enabled:!remove&&auto});
   setFile(null);setFormat('');if(remove)setAuto(false);await onSaved();toast.ok('تم حفظ صوت السيرة');
  }catch(e:any){toast.err(e.message||'تعذر حفظ الصوت');}finally{setBusy(false);}
 }
 return <section className="stack"><h3><Localized text={"صوت السيرة الشخصية"} /></h3><p className="muted"><Localized text={"سجّل أو ارفع MP3 أو M4A أو WAV أو OGG أو WebM حتى 30 ثانية و3 ميغابايت."} /></p>
 <div className="row"><button type="button" className="btn ghost" disabled={busy||starting} onClick={()=>void record()}>{recording?<Localized text={"إيقاف التسجيل"} />:'🎙 تسجيل صوت'}</button>
 <label className="btn ghost"><Localized text={"رفع ملف صوت"} /><input className="guide-file-input" type="file" accept=".mp3,.m4a,.wav,.ogg,.webm,.aac,audio/*" disabled={busy||recording||starting}
 onChange={e=>{void choose(e.target.files?.[0]);e.target.value='';}}/></label></div>
 {preview?<audio controls src={preview}/>:path&&<audio controls src={supabase().storage.from('chat').getPublicUrl(path).data.publicUrl}/>}
 <label className="row"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> <Localized text={"تشغيل تلقائي عند زيارة البروفايل"} /></label>
 <div className="row"><button className="btn" disabled={busy||recording||starting||(!path&&!file)} onClick={()=>void save()}><Localized text={"حفظ الصوت"} /></button>
 {path&&<button className="btn ghost" disabled={busy||recording||starting} onClick={()=>void save(true)}><Localized text={"إزالة الصوت"} /></button>}</div></section>;
}
export function ProfileVoicePlayer({path,enabled}:{path?:string|null;enabled?:boolean}){
 const audio=useRef<HTMLAudioElement>(null),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const a=audio.current;if(!a||!enabled)return;
  let mute=false;try{mute=localStorage.getItem('profile-voice-muted')==='1';}catch{}
  if(!mute)void a.play().catch(()=>setBlocked(true));return ()=>a.pause();
 },[path,enabled]);
 if(!path)return null;
 return <div className="profile-voice-player"><small><Localized text={"🎙 صوت السيرة"} /></small><audio ref={audio} controls preload="none" src={supabase().storage.from('chat').getPublicUrl(path).data.publicUrl} onPlay={()=>setBlocked(false)}/>
 {blocked&&<small><Localized text={"اضغط تشغيل للاستماع إلى صوت السيرة."} /></small>}</div>;
}
