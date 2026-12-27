'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { SOUND_KINDS, SOUND_LABELS, playHubSound, saveSoundPrefs, soundPrefs, type SoundKind } from '@/lib/ui-sound';
import { supabase } from '@/lib/supabase/client';
import { useToast } from './Toast';

export function SoundSettings() {
  const [prefs,setPrefs]=useState({enabled:true,volume:.5});
  useEffect(()=>{ setPrefs(soundPrefs()); const sync=()=>setPrefs(soundPrefs()); window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync); },[]);
  function save(p:typeof prefs) { setPrefs(p); saveSoundPrefs(p); }
  return <div className="stack">
    <label className="settings-line"><span><b><Localized text={"أصوات التطبيق"} /></b><small><Localized text={"الأزرار والشراء والإنفاق والتنبيهات"} /></small></span>
      <input type="checkbox" checked={prefs.enabled} onChange={e=>save({...prefs,enabled:e.target.checked})} /></label>
    <label className="f"><span><Localized text={"مستوى الصوت ·"} /> {Math.round(prefs.volume*100)}%</span>
      <input type="range" min={0} max={100} value={Math.round(prefs.volume*100)} onChange={e=>save({...prefs,volume:Number(e.target.value)/100})} /></label>
    <button className="btn sm ghost" data-sound="off" onClick={()=>playHubSound('click',true)}><Localized text={"تجربة الصوت"} /></button>
  </div>;
}
export function SoundAssetAdmin() {
  const toast=useToast();
  const [assets,setAssets]=useState<Partial<Record<SoundKind,string>>>({});
  const [busy,setBusy]=useState<SoundKind|null>(null);
  async function load() {
    const {data,error}=await supabase().from('ui_sound_assets').select('kind,path');
    if(error) { toast.err(error.message); return; }
    setAssets(Object.fromEntries((data || []).map((r:any)=>[r.kind,r.path])));
  }
  useEffect(()=>{void load();},[]); // eslint-disable-line react-hooks/exhaustive-deps
  async function upload(kind:SoundKind,file?:File) {
    if(!file || busy) return;
    const extensions:Record<string,string>={'audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/webm':'webm'};
    const mime=file.type.split(';')[0], ext=extensions[mime];
    if(!ext || file.size<1 || file.size>1048576) { toast.err('اختر ملف صوت مدعوماً حتى 1 ميغابايت'); return; }
    setBusy(kind);
    try {
      const sb=supabase(), path=kind+'/'+crypto.randomUUID()+'.'+ext;
      const {error}=await sb.storage.from('ui-sounds').upload(path,file,{contentType:mime});
      if(error) throw error;
      const saved=await sb.from('ui_sound_assets').upsert({kind,path,updated_at:new Date().toISOString()});
      if(saved.error) throw saved.error;
      await load(); window.dispatchEvent(new Event('hub-sound-assets')); toast.ok('تم حفظ الصوت');
    } catch(e:any) { toast.err(e.message || 'تعذر رفع الصوت'); } finally { setBusy(null); }
  }
  async function remove(kind:SoundKind) {
    const {error}=await supabase().from('ui_sound_assets').delete().eq('kind',kind);
    if(error) { toast.err(error.message); return; }
    await load(); window.dispatchEvent(new Event('hub-sound-assets')); toast.ok('أزيل الصوت من الإعدادات');
  }
  return <section className="card stack"><h2><Localized text={"أصوات التطبيق"} /></h2><p className="muted"><Localized text={"ارفع مقطعاً قصيراً لكل نوع. الحجم الأقصى 1 ميغابايت."} /></p>
    {SOUND_KINDS.map(kind=><div key={kind} className="settings-line"><b>{SOUND_LABELS[kind]}</b><div className="row">
      {assets[kind] && <><button className="btn sm ghost" onClick={()=>playHubSound(kind,true)}>▶</button><button className="btn sm ghost" onClick={()=>void remove(kind)}><Localized text={"إزالة"} /></button></>}
      <label className="btn sm ghost">{busy===kind?'جارٍ الرفع…':assets[kind]?'استبدال':'رفع صوت'}
        <input type="file" hidden accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/webm" disabled={!!busy}
          onChange={e=>{void upload(kind,e.target.files?.[0]);e.target.value='';}} /></label>
    </div></div>)}</section>;
}
