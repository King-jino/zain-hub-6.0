'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useToast } from './Toast';
import { useI18n } from '@/lib/i18n';
export function LevelAudioAdmin(){
 const {lang}=useI18n();
 const toast=useToast(),[tier,setTier]=useState(''),[url,setUrl]=useState(''),[busy,setBusy]=useState(false);
 const key=tier===''?'level_up_audio':'level_up_audio_'+tier;
 useEffect(()=>{let live=true;setUrl('');
  void supabase().from('settings').select('value').eq('key',key).maybeSingle().then(({data}:{data:{value:unknown}|null})=>{
   if(live&&typeof data?.value==='string'&&data.value)setUrl(supabase().storage.from('ui-sounds').getPublicUrl(data.value).data.publicUrl);
  });return ()=>{live=false;};
 },[key]);
 async function save(value:string){
  const {error}=await supabase().from('settings').upsert({key,value,updated_at:new Date().toISOString()});if(error)throw error;
 }
 async function upload(f?:File){
  if(!f)return;
  const types:Record<string,string>={'audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/webm':'webm','audio/aac':'aac'};
  const raw=f.type.split(';')[0],ext=types[raw]||(!raw||raw==='application/octet-stream'?f.name.split('.').pop()?.toLowerCase():undefined);
  const mime=ext&&({mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',webm:'audio/webm',aac:'audio/aac'} as Record<string,string>)[ext];
  if(!ext||!mime||!f.size||f.size>10485760){toast.err('اختر ملف صوت حتى 10 ميغابايت');return;}
  setBusy(true);
  try{const path='levels/'+crypto.randomUUID()+'.'+ext;
   const {error}=await supabase().storage.from('ui-sounds').upload(path,f,{contentType:mime});if(error)throw error;
   await save(path);setUrl(supabase().storage.from('ui-sounds').getPublicUrl(path).data.publicUrl);toast.ok('تم حفظ صوت التهنئة');
  }catch(e:any){toast.err(e.message);}finally{setBusy(false);}
 }
 return <section className="card stack"><h2><Localized text={"أصوات ترقية المستوى"} /></h2>
  <p className="muted">{lang==='en'?'Level audio plays at level 10 and every 5 levels thereafter. The general sound is used when no level sound is set.':'يعمل صوت التهنئة عند المستوى 10 ثم كل 5 مستويات. يُستخدم الصوت العام عند غياب صوت المستوى.'}</p>
  <select className="input" value={tier} disabled={busy} onChange={e=>setTier(e.target.value)}>
   <option value=""><Localized text={"الصوت العام"} /></option>{Array.from({length:19},(_,i)=><option key={i} value={String(i+1)}>Level {(i+2)*5}</option>)}</select>
  {url&&<audio controls src={url}/>}
  <label className="btn"><Localized text={"رفع أو استبدال الصوت"} /><input className="guide-file-input" type="file" accept="audio/*" disabled={busy}
   onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label>
  <button className="btn ghost" disabled={busy||!url} onClick={async()=>{setBusy(true);try{await save('');setUrl('');toast.ok('أزيل الصوت');}catch(e:any){toast.err(e.message);}finally{setBusy(false);}}}><Localized text={"إزالة الصوت"} /></button>
 </section>;
}
