'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { guideRecordings } from '@/lib/guide-recordings';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import { useToast } from './Toast';

export function GuideRecordingAdmin(){
 const toast=useToast(),{refresh}=useMe();
 const [id,setId]=useState<string>('general'),[url,setUrl]=useState(''),[busy,setBusy]=useState(false);
 const recording=guideRecordings.find(r=>r.id===id)!;
 useEffect(()=>{let live=true;setUrl('');
  void supabase().from('settings').select('value').eq('key',recording.key).maybeSingle().then(({data}:{data:{value:unknown}|null})=>{
   if(live&&typeof data?.value==='string'&&data.value)setUrl(supabase().storage.from('ui-sounds').getPublicUrl(data.value).data.publicUrl);
  });return ()=>{live=false;};
 },[recording.key]);
 async function save(value:string){
  const {error}=await supabase().from('settings').upsert({key:recording.key,value,updated_at:new Date().toISOString()});
  if(error)throw error;
  await refresh();
 }
 async function upload(file?:File){
  if(!file)return;
  const types:Record<string,string>={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/webm':'webm','audio/aac':'aac'};
  const mime=file.type.split(';')[0],ext=types[mime]||(!mime||mime==='application/octet-stream'?file.name.split('.').pop()?.toLowerCase():'');
  const normalized=ext&&({mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',webm:'audio/webm',aac:'audio/aac'} as Record<string,string>)[ext];
  if(!normalized||!file.size||file.size>10485760){toast.err('اختر ملف صوت حتى 10 ميغابايت');return;}
  setBusy(true);
  try{const path='guide/'+crypto.randomUUID()+'.'+ext;
   const {error}=await supabase().storage.from('ui-sounds').upload(path,file,{contentType:normalized});if(error)throw error;
   await save(path);setUrl(supabase().storage.from('ui-sounds').getPublicUrl(path).data.publicUrl);toast.ok('تم حفظ الصوت');
  }catch(e:any){toast.err(e.message||'تعذر رفع الصوت');}finally{setBusy(false);}
 }
 return <section className="card stack"><h2><Localized text={"تسجيلات المرشد · 29 نصاً"} /></h2>
  <p className="muted"><Localized text={"اختر النص واقرأه أو ارفع تسجيله. لكل نص ملف مستقل حتى 10 ميغابايت."} /></p>
  <label className="f"><span><Localized text={"النص"} /></span><select className="input" value={id} disabled={busy} onChange={e=>setId(e.target.value)}>
   {guideRecordings.map((r,i)=><option key={r.id} value={r.id}>{String(i+1).padStart(2,'0')} · {r.title}</option>)}
  </select></label>
  <p className="card" dir="rtl">{recording.text}</p>
  {url?<audio controls src={url}/>:<small className="muted"><Localized text={"لا يوجد تسجيل لهذا النص حتى الآن."} /></small>}
  <label className="btn"><Localized text={"رفع أو استبدال التسجيل"} /><input className="guide-file-input" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.webm,.aac" disabled={busy}
   onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label>
  <button className="btn ghost" disabled={busy||!url} onClick={async()=>{setBusy(true);
   try{await save('');setUrl('');toast.ok('أزيل التسجيل');}catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }}><Localized text={"إزالة التسجيل"} /></button>
 </section>;
}
