'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase/client';
import type { Profile, Settings } from '@/lib/util';

type Ctx = { me: Profile | null; settings: Settings | null; refresh: () => Promise<void> };
const MeCtx = createContext<Ctx>({ me: null, settings: null, refresh: async () => {} });
export const useMe = () => useContext(MeCtx);

export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);

  const refresh = useCallback(async () => {
    const sb = supabase();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return;
    const [{ data: p }, { data: s }] = await Promise.all([
      sb.from('profiles').select('*').eq('id', user.id).single(),
      sb.from('settings').select('key,value'),
    ]);
    if (p) setMe(p as Profile);
    if (s) setSettings(Object.fromEntries(s.map((r: any) => [r.key, r.value])) as unknown as Settings);
  }, []);

  useEffect(() => { void refresh(); const focus=()=>{void refresh();}; const timer=window.setInterval(()=>{if(document.visibilityState==='visible')focus();},30000); window.addEventListener('focus',focus); return ()=>{clearInterval(timer);window.removeEventListener('focus',focus);}; }, [refresh]);
  return <MeCtx.Provider value={{ me, settings, refresh }}>{children}</MeCtx.Provider>;
}
