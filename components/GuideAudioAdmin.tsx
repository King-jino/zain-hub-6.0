'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useToast } from './Toast';
import { unlocks } from './GuideBubble';

export function GuideAudioAdmin(){
 const toast=useToast(),[busy,setBusy]=useState(false),[section,setSection]=useState("guide_audio");
 async function upload(file?:File){
  if(!file)return;
  const ext:Record<string,string>={'audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/webm':'webm'};
  const mime=file.type.split(';')[0],suffix=ext[mime];
  if(!suffix||file.size>1048576||file.size===0){toast.err('اختر ملف صوت حتى 1 ميغابايت');return;}
  setBusy(true);
  try{
   const sb=supabase(),path='guide/'+crypto.randomUUID()+'.'+suffix;
   const up=await sb.storage.from('ui-sounds').upload(path,file,{contentType:mime});if(up.error)throw up.error;
   const save=await sb.from('settings').upsert({key:section,value:path,updated_at:new Date().toISOString()});
   if(save.error)throw save.error;toast.ok('تم حفظ صوت المرشد');
  }catch(e:any){toast.err(e.message||'تعذر الحفظ');}finally{setBusy(false);}
 }
 return <section className="card stack"><h2>صوت المرشد التعليمي</h2>
 <p>ارفع تسجيلك الصوتي حتى 1 ميغابايت.</p><select className="input" value={section} onChange={e=>setSection(e.target.value)}><option value="guide_audio">الصوت العام</option>{Object.entries(unlocks).map(([path,v])=><option key={path} value={'guide_audio_'+path.slice(1)}>{v.title}</option>)}</select><label className="btn">رفع صوت المرشد
 <input hidden type="file" accept="audio/*" disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label>
 <button className="btn ghost" disabled={busy} onClick={async()=>{
 const {error}=await supabase().from('settings').upsert({key:section,value:'',updated_at:new Date().toISOString()});
 error?toast.err(error.message):toast.ok('أزيل صوت المرشد');
 }}>إزالة الصوت</button></section>;
}
