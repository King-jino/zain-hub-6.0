'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import type { Profile } from '@/lib/util';

type Viewer = { id: string; name: string };
export function useCinemaPresence(sessionId: string | undefined, me: Profile | null) {
  const [viewers,setViewers]=useState<Viewer[]>([]);
  const [connected,setConnected]=useState(false);
  const id=me?.id, name=me?.display_name || me?.username;
  useEffect(()=>{
    setViewers([]);setConnected(false);
    if(!sessionId || !id || !name)return;
    const sb=supabase();
    const ch=sb.channel('cinema-presence-'+sessionId,{config:{presence:{key:id}}});
    ch.on('presence',{event:'sync'},()=>{
      const state=ch.presenceState() as Record<string, Viewer[]>;
      const unique=new Map<string,Viewer>();
      Object.values(state).flat().forEach(v=>{if(v.id)unique.set(v.id,v);});
      setViewers([...unique.values()]);
    }).subscribe((status:string)=>{
      setConnected(status==='SUBSCRIBED');
      if(status==='SUBSCRIBED')void ch.track({id,name});
    });
    return ()=>{void ch.untrack();void sb.removeChannel(ch);};
  },[sessionId,id,name]);
  return {viewers,connected};
}
