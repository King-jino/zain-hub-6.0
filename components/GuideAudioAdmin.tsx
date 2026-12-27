'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { defaultGuideContent, getGuideContent, guideKey, guideSections, type GuideContent } from '@/lib/guide-content';
import { GuideRecordingAdmin } from './GuideRecordingAdmin';
import { GuideTourAdmin } from './GuideTourAdmin';
import { useToast } from './Toast';
import { useMe } from './Me';

export function GuideAudioAdmin(){
 const toast=useToast(),{refresh}=useMe();
 const [section,setSection]=useState('/'),[content,setContent]=useState<GuideContent>(defaultGuideContent('/'));
 const [enabled,setEnabled]=useState(true),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;
  void supabase().from('settings').select('value').eq('key','guide_enabled').maybeSingle().then(({data}:{data:{value:unknown}|null})=>{if(live)setEnabled(data?.value!==false);});
  return ()=>{live=false;};
 },[]);
 useEffect(()=>{let live=true;setContent(defaultGuideContent(section));
  void getGuideContent(section).then(c=>{if(live)setContent(c);}).catch(()=>{});
  return ()=>{live=false;};
 },[section]);
 async function save(key:string,value:unknown){
  const {error}=await supabase().from('settings').upsert({key,value,updated_at:new Date().toISOString()});
  if(error)throw error;
 }
 return <div className="stack"><section className="card stack guide-admin"><h1><Localized text={"إدارة المرشد التعليمي"} /></h1>
  <label className="row"><input type="checkbox" checked={enabled} disabled={busy} onChange={async e=>{
   const v=e.target.checked;setBusy(true);try{await save('guide_enabled',v);setEnabled(v);await refresh();toast.ok('تم تحديث حالة المرشد');}
   catch(er:any){toast.err(er.message);}finally{setBusy(false);}
  }}/> <Localized text={"تفعيل المرشد والجولة"} /></label>
  <label className="f"><span><Localized text={"القسم"} /></span><select className="input" value={section} disabled={busy} onChange={e=>setSection(e.target.value)}>
   {guideSections.map(t=><option key={t.path} value={t.path}>{t.title}</option>)}</select></label>
  <label className="f"><span><Localized text={"نص الشرح"} /></span><textarea className="input" rows={4} maxLength={2000} value={content.explain} onChange={e=>setContent({...content,explain:e.target.value})}/></label>
  <label className="f"><span><Localized text={"الأمثلة"} /></span><textarea className="input" rows={3} maxLength={2000} value={content.examples} onChange={e=>setContent({...content,examples:e.target.value})}/></label>
  <div className="row"><button className="btn" disabled={busy||!content.explain.trim()} onClick={async()=>{
   setBusy(true);try{await save('guide_content_'+guideKey(section),content);toast.ok('تم حفظ الشرح');}
   catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }}><Localized text={"حفظ الشرح"} /></button><button className="btn ghost" disabled={busy} onClick={()=>setContent(defaultGuideContent(section))}><Localized text={"استعادة النص الافتراضي"} /></button></div>
 </section><GuideRecordingAdmin/><GuideTourAdmin/></div>;
}
