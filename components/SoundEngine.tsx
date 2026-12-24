'use client';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';
import { playHubSound, soundPrefs, type SoundKind } from '@/lib/ui-sound';

export function SoundEngine() {
  useEffect(() => {
    let live=true, urls:Partial<Record<SoundKind,string>>={}, lastClick=0;
    const playing=new Set<HTMLAudioElement>();
    async function load() {
      try {
        const sb=supabase();
        const {data}=await sb.from('ui_sound_assets').select('kind,path');
        if(!live || !data) return;
        urls=Object.fromEntries(data.map((r:{kind:string;path:string})=>[r.kind,sb.storage.from('ui-sounds').getPublicUrl(r.path).data.publicUrl]));
      } catch {}
    }
    const play=(e:Event) => {
      const {kind,preview}=(e as CustomEvent<{kind:SoundKind;preview?:boolean}>).detail || {};
      const prefs=soundPrefs(), url=urls[kind];
      if(!url || (!prefs.enabled && !preview)) return;
      try {
        const audio=new Audio(url); audio.volume=prefs.volume; playing.add(audio);
        const done=()=>playing.delete(audio);
        audio.addEventListener('ended',done,{once:true}); audio.addEventListener('error',done,{once:true});
        void audio.play().catch(done);
      } catch {}
    };
    const click=(e:MouseEvent) => {
      const target=e.target as Element|null;
      const control=target?.closest('button,a,[role="button"]');
      if(!control || control.hasAttribute('disabled') || control.getAttribute('data-sound')==='off') return;
      if(Date.now()-lastClick<100) return;
      lastClick=Date.now(); playHubSound('click');
    };
    window.addEventListener('hub-sound',play);
    document.addEventListener('click',click,true);
    void load();
    const auth=supabase().auth.onAuthStateChange(()=>{ window.setTimeout(()=>{void load();},0); });
    window.addEventListener('hub-sound-assets',load);
    window.addEventListener('focus',load);
    return () => {
      live=false; auth.data.subscription.unsubscribe(); window.removeEventListener('hub-sound',play);
      document.removeEventListener('click',click,true); window.removeEventListener('hub-sound-assets',load);
      window.removeEventListener('focus',load);
      playing.forEach(a=>a.pause()); playing.clear();
    };
  },[]);
  return null;
}
