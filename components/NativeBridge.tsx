'use client';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';

type AndroidHub = { enroll: (accessToken: string) => void; needsLogin: () => void; signOut: () => void; openAppMenu?:()=>void;
  record?: (id: string, seconds: number) => void; stopRecord?: (id: string) => void; setChatFocus?: (focused:boolean) => void };
declare global { interface Window { NativeHub?: AndroidHub; __zainNativeReady?: boolean } }

export function NativeBridge() {
  useEffect(() => {
    if (!window.NativeHub) return;
    window.__zainNativeReady = true;
    const sb = supabase();
    const enroll = async () => {
      const { data } = await sb.auth.getSession();
      if (data.session) window.NativeHub?.enroll(data.session.access_token);
      else window.NativeHub?.needsLogin();
    };
    const { data: { subscription } } = sb.auth.onAuthStateChange((event: string) => {
      if (event === 'SIGNED_OUT') window.NativeHub?.signOut();
    });
    window.addEventListener('zain-native-enroll', enroll);
    return () => { window.__zainNativeReady = false; subscription.unsubscribe(); window.removeEventListener('zain-native-enroll', enroll); };
  }, []);
  return null;
}
