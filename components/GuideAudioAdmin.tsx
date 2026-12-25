'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { defaultGuideContent, getGuideContent, guideAudioKey, guideKey, guideSections, type GuideContent } from '@/lib/guide-content';
import { useToast } from './Toast';
import { useMe } from './Me';

export function GuideAudioAdmin(){
 const toast=useToast(),{refresh}=useMe();
 const [section,setSection]=useState('/'),[content,setContent]=useState<GuideContent>(defaultGuideContent('/'));
 const [audio,setAudio]=useState(''),[enabled,setEnabled]=useState(true),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;
  void supabase().from('settings').select('value').eq('key','guide_enabled').maybeSingle().then(({data}:{data:{value:unknown}|null})=>{if(live)setEnabled(data?.value!==false);});
  return ()=>{live=false;};
 },[]);
 useEffect(()=>{let live=true;setAudio('');setContent(defaultGuideContent(section));
  void getGuideContent(section).then(c=>{if(live)setContent(c);}).catch(()=>{});
  void supabase().from('settings').select('value').eq('key',guideAudioKey(section)).maybeSingle().then(({data}:{data:{value:unknown}|null})=>{
   if(live&&typeof data?.value==='string'&&data.value)setAudio(supabase().storage.from('ui-sounds').getPublicUrl(data.value).data.publicUrl);
  });return ()=>{live=false;};
 },[section]);
 async function save(key:string,value:unknown){
  const {error}=await supabase().from('settings').upsert({key,value,updated_at:new Date().toISOString()});
  if(error)throw error;
 }
 async function upload(file?:File){
  if(!file)return;
  const types:Record<string,string>={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/webm':'webm','audio/aac':'aac'};
  const mime=file.type.split(';')[0],ext=types[mime]||(!mime?file.name.split('.').pop()?.toLowerCase():'');
  const normalized=ext&&({mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',webm:'audio/webm',aac:'audio/aac'} as Record<string,string>)[ext];
  if(!normalized||!file.size||file.size>10485760){toast.err('اختر ملف صوت حتى 10 ميغابايت');return;}
  setBusy(true);
  try{const path='guide/'+crypto.randomUUID()+'.'+ext;
   const {error}=await supabase().storage.from('ui-sounds').upload(path,file,{contentType:normalized});if(error)throw error;
   await save(guideAudioKey(section),path);setAudio(supabase().storage.from('ui-sounds').getPublicUrl(path).data.publicUrl);toast.ok('تم حفظ الصوت');
  }catch(e:any){toast.err(e.message||'تعذر رفع الصوت');}finally{setBusy(false);}
 }
 return <section className="card stack guide-admin"><h1>إدارة المرشد التعليمي</h1>
  <label className="row"><input type="checkbox" checked={enabled} disabled={busy} onChange={async e=>{
   const v=e.target.checked;setBusy(true);try{await save('guide_enabled',v);setEnabled(v);await refresh();toast.ok('تم تحديث حالة المرشد');}
   catch(er:any){toast.err(er.message);}finally{setBusy(false);}
  }}/> تفعيل المرشد والجولة</label>
  <label className="f"><span>القسم</span><select className="input" value={section} disabled={busy} onChange={e=>setSection(e.target.value)}>
   {guideSections.map(t=><option key={t.path} value={t.path}>{t.title}</option>)}</select></label>
  <label className="f"><span>نص الشرح</span><textarea className="input" rows={4} maxLength={2000} value={content.explain} onChange={e=>setContent({...content,explain:e.target.value})}/></label>
  <label className="f"><span>الأمثلة</span><textarea className="input" rows={3} maxLength={2000} value={content.examples} onChange={e=>setContent({...content,examples:e.target.value})}/></label>
  <div className="row"><button className="btn" disabled={busy||!content.explain.trim()} onClick={async()=>{
   setBusy(true);try{await save('guide_content_'+guideKey(section),content);toast.ok('تم حفظ الشرح');}
   catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }}>حفظ الشرح</button><button className="btn ghost" disabled={busy} onClick={()=>setContent(defaultGuideContent(section))}>استعادة النص الافتراضي</button></div>
  <h2>الصوت</h2><p className="muted">ارفع صوتاً حتى 10 ميغابايت لهذا القسم. صوت الرئيسية هو الصوت العام عند غياب صوت خاص.</p>
  {audio&&<audio controls src={audio}/>}
  <label className="btn">رفع أو استبدال الصوت<input className="guide-file-input" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.webm,.aac" disabled={busy}
   onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label>
  <button className="btn ghost" disabled={busy||!audio} onClick={async()=>{
   setBusy(true);try{await save(guideAudioKey(section),'');setAudio('');toast.ok('أزيل صوت القسم');}
   catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }}>إزالة صوت القسم</button>
 </section>;
}
