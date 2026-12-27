'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

export function coverUrl(path?:string|null) {
  return path ? supabase().storage.from('profile-covers').getPublicUrl(path).data.publicUrl : null;
}
export function ProfileCoverSettings({userId,initialPath,initialBlur,onSaved}:{
  userId:string;initialPath?:string|null;initialBlur?:number;onSaved:()=>Promise<void>;
}) {
  const toast=useToast();
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState('');
  const [path,setPath]=useState(initialPath||null),[blur,setBlur]=useState(initialBlur||0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);},[file]);
  const url=preview||coverUrl(path);
  function choose(f?:File) {
    if(!f)return;
    if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>5242880||f.size===0) {
      toast.err('اختر صورة JPG أو PNG أو WebP حتى 5 ميغابايت');return;
    }
    setFile(f);
  }
  async function save() {
    if(busy)return;setBusy(true);
    try {
      let next=path;
      if(file) {
        const ext:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
        next=userId+'/'+crypto.randomUUID()+'.'+ext[file.type];
        const {error}=await supabase().storage.from('profile-covers').upload(next,file,{contentType:file.type});
        if(error)throw error;
      }
      await rpc('save_profile_cover',{p_path:next,p_blur:blur});
      setPath(next);setFile(null);await onSaved();toast.ok('تم حفظ خلفية البروفايل');
    } catch(e:any){toast.err(e.message||'تعذر حفظ الخلفية');} finally{setBusy(false);}
  }
  return <div className="stack cover-settings">
    <div className="cover-preview">{url?<img src={url} alt="معاينة الخلفية" style={{filter:'blur('+blur+'px)'}}/>:<span><Localized text={"الخلفية الافتراضية"} /></span>}</div>
    <label className="btn ghost"><Localized text={"اختيار صورة من المعرض"} /><input hidden type="file" accept="image/jpeg,image/png,image/webp"
      onChange={e=>{choose(e.target.files?.[0]);e.target.value='';}}/></label>
    <label className="f"><span>ضبابية الخلفية · {blur} px</span><input type="range" min={0} max={24} step={1} value={blur}
      onChange={e=>setBlur(Number(e.target.value))}/></label>
    <div className="row"><button className="btn" disabled={busy} onClick={()=>void save()}><Localized text={"حفظ الخلفية"} /></button>
      <button className="btn ghost" disabled={busy} onClick={()=>{setFile(null);setPath(null);setBlur(0);}}><Localized text={"استعادة الافتراضي"} /></button></div>
    <small className="muted"><Localized text={"اضغط حفظ لتطبيق التغييرات على ملفك."} /></small>
  </div>;
}
