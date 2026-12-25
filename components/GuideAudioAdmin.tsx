'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useToast } from './Toast';
import { unlocks } from './GuideBubble';

export function GuideAudioAdmin(){
 const toast=useToast(),[busy,setBusy]=useState(false),[section,setSection]=useState("guide_audio");
 async function upload(file?:File){
  if(!file)return;
  const ext:Record<string,string>={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/webm':'webm','audio/aac':'aac'};
  const raw=file.type.split(';')[0],suffix=ext[raw]||(!raw||raw==='application/octet-stream'?file.name.split('.').pop()?.toLowerCase():undefined);
  const mime=suffix&&({mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',webm:'audio/webm',aac:'audio/aac'} as Record<string,string>)[suffix];
  if(!mime||file.size>10485760||file.size===0){toast.err('اختر ملف صوت مدعوماً حتى 10 ميغابايت');return;}
  setBusy(true);
  try{
   const sb=supabase(),path='guide/'+crypto.randomUUID()+'.'+suffix;
   const up=await sb.storage.from('ui-sounds').upload(path,file,{contentType:mime});if(up.error)throw up.error;
   const save=await sb.from('settings').upsert({key:section,value:path,updated_at:new Date().toISOString()});
   if(save.error)throw save.error;toast.ok('تم حفظ صوت المرشد');
  }catch(e:any){toast.err(e.message||'تعذر الحفظ');}finally{setBusy(false);}
 }
 return <section className="card stack"><h2>صوت المرشد التعليمي</h2>
 <p>ارفع تسجيلك الصوتي حتى 10 ميغابايت.</p><select className="input" value={section} onChange={e=>setSection(e.target.value)}><option value="guide_audio">الصوت العام</option><option value="guide_audio_intro">التعريف بالمرشد</option>{Object.entries(unlocks).map(([path,v])=><option key={path} value={'guide_audio_'+path.slice(1)}>{v.title}</option>)}</select><label className="btn">رفع صوت المرشد
 <input className="guide-file-input" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.webm,.aac" disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label>
 <button className="btn ghost" disabled={busy} onClick={async()=>{
 const {error}=await supabase().from('settings').upsert({key:section,value:'',updated_at:new Date().toISOString()});
 error?toast.err(error.message):toast.ok('أزيل صوت المرشد');
 }}>إزالة الصوت</button></section>;
}
