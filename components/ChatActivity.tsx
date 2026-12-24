'use client';
import { useEffect } from 'react';
import { rpc } from '@/lib/util';
export function ChatActivity() {
  useEffect(() => {
    const ping = (active: boolean) => { void rpc('track_chat_time',{p_active:active}).catch(() => {}); };
    const change = () => ping(document.visibilityState === 'visible');
    change();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') ping(true); },30000);
    document.addEventListener('visibilitychange',change);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',change); ping(false); };
  }, []);
  return null;
}
