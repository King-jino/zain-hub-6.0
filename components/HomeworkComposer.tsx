'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { nativeVoice } from '@/lib/native-recording';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';
import { homeworkMedia } from '@/lib/homework-media';

type Clip={id:string;blob:Blob;kind:'audio'|'video';name:string;path?:string};
const MAX=52428800;
const EXT:Record<string,string>={'audio/webm':'webm','audio/mp4':'m4a','audio/mpeg':'mp3','audio/wav':'wav',
  'audio/x-wav':'wav','audio/ogg':'ogg','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'};
function Preview({clip}:{clip:Clip}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{const u=URL.createObjectURL(clip.blob);setUrl(u);return ()=>URL.revokeObjectURL(u);},[clip.blob]);
  if(!url) return null;
  return clip.kind==='video'?<video controls playsInline src={url} />:<audio controls preload="metadata" src={url} />;
}
export function HomeworkComposer({lessonId,userId,done}:{lessonId:string;userId:string;done:()=>void}) {
  const toast=useToast(), [clips,setClips]=useState<Clip[]>([]), [note,setNote]=useState('');
  const [recording,setRecording]=useState(false), [starting,setStarting]=useState(false), [busy,setBusy]=useState(false);
  const recorder=useRef<MediaRecorder|null>(null), stream=useRef<MediaStream|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null), mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);
    if(recorder.current?.state==='recording'){recorder.current.onstop=null;recorder.current.stop();}
    stream.current?.getTracks().forEach(t=>t.stop());};},[]);
  const audioCount=clips.filter(c=>c.kind==='audio').length, videoCount=clips.length-audioCount;
  function add(blob:Blob,name:string,ac=audioCount,vc=videoCount) {
    const media=homeworkMedia(blob,name),kind=media?.kind;
    if(!kind || blob.size<1 || blob.size>MAX) {toast.err('اختر صوتاً أو فيديو حتى 50 ميغابايت');return false;}
    if((kind==='audio' && ac>=4)||(kind==='video' && vc>=1)) {toast.err('الحد أربعة مقاطع صوتية وفيديو واحد');return false;}
    setClips(old=>[...old,{id:crypto.randomUUID(),blob,kind,name}]);
    return true;
  }
  async function start() {
    if(starting || recording || busy || audioCount>=4) return;
    setStarting(true);
    try {
      const native = nativeVoice(120);
      if (native) { const audio = await native; if (audio && mounted.current) add(audio, 'تسجيل صوتي'); return; }
      const mic=await openStudioMicrophone();
      if(!mounted.current){mic.getTracks().forEach(t=>t.stop());return;}
      stream.current=mic;
      const r=studioRecorder(mic), chunks:Blob[]=[];
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onstop=()=>{mic.getTracks().forEach(t=>t.stop());if(timer.current)clearTimeout(timer.current);
        if(mounted.current){setRecording(false);add(new Blob(chunks,{type:r.mimeType.split(';')[0]}),'تسجيل صوتي');}};
      recorder.current=r;r.start();setRecording(true);
      timer.current=setTimeout(()=>{if(r.state==='recording')r.stop();},120000);
    } catch {stream.current?.getTracks().forEach(t=>t.stop());toast.err('تعذر الوصول إلى الميكروفون');}
    finally {if(mounted.current)setStarting(false);}
  }
  async function submit() {
    if(!clips.length || busy || recording || starting) return;
    setBusy(true);
    try {
      const paths:string[]=[];
      for(const clip of clips) {
        let path=clip.path;
        if(!path) {
          const media=homeworkMedia(clip.blob,clip.name);
          if(!media)throw new Error('تعذر التعرف على الملف');
          path=userId+'/'+lessonId+'-'+clip.id+'.'+media.ext;
          const {error}=await supabase().storage.from('academy-submissions').upload(path,clip.blob,{contentType:media.mime});
          if(error) throw new Error(error.message);
          const saved=path;
          setClips(old=>old.map(c=>c.id===clip.id?{...c,path:saved}:c));
        }
        paths.push(path);
      }
      await rpc('submit_academy_files',{p_lesson:lessonId,p_paths:paths,p_kinds:clips.map(c=>c.kind),p_note:note});
      toast.ok('أُرسل الواجب للمراجعة');setClips([]);setNote('');done();
    } catch(e:any){toast.err(e.message || 'تعذر إرسال الواجب');} finally {setBusy(false);}
  }
  return <section className="homework-composer stack">
    <div className="row between"><h3><Localized text={"المقاطع الصوتية"} /></h3><span className="badge">{audioCount} / 4</span></div>
    <p className="muted"><Localized text={"سجّل أو ارفع حتى أربعة مقاطع صوتية، ويمكنك إرفاق فيديو واحد حتى 50 ميغابايت."} /></p>
    {clips.map((clip,i)=><div className="homework-clip" key={clip.id}>
      <div className="row between"><b>{i+1} · {clip.name}</b><button className="btn sm ghost" disabled={busy || recording} onClick={()=>setClips(old=>old.filter(c=>c.id!==clip.id))}><Localized text={"إزالة"} /></button></div>
      <Preview clip={clip} /></div>)}
    <div className="row">
      <button className={'btn sm '+(recording?'danger':'')} disabled={busy || starting || (!recording && audioCount>=4)}
        onClick={()=>recording?recorder.current?.stop():void start()}>{recording?<Localized text={"إيقاف التسجيل"} />:'🎙 تسجيل مقطع'}</button>
      <label className="btn sm ghost"><Localized text={"رفع ملف"} />
        <input hidden type="file" multiple accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.opus,.ogg,.amr,.aiff,.3ga,video/mp4,video/webm,video/quicktime" disabled={busy || recording || starting}
          onChange={e=>{let ac=audioCount,vc=videoCount;
            for(const file of Array.from(e.target.files || [])) if(add(file,file.name,ac,vc)) {if(homeworkMedia(file,file.name)?.kind==='audio')ac++;else vc++;}
            e.target.value='';}} /></label>
    </div>
    <label className="f"><span><Localized text={"ملاحظات للمدرب · اختياري"} /></span><textarea className="input" rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} /></label>
    <button className="btn block" disabled={!clips.length || busy || recording || starting} onClick={()=>void submit()}>{busy?'جارٍ الإرسال…':<Localized text={"إرسال الواجب"} />}</button>
  </section>;
}
