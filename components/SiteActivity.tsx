'use client';
import { useEffect } from 'react';
import { rpc } from '@/lib/util';

export function SiteActivity({ userId }: { userId: string }) {
  useEffect(() => {
    const session = crypto.randomUUID();
    const ping = (active: boolean) => {
      void rpc('track_site_time', { p_session: session, p_active: active }).catch(() => {});
    };
    const visibility = () => ping(document.visibilityState === 'visible');
    const leave = () => ping(false);
    visibility();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') ping(true);
    }, 30000);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', visibility);
      leave();
    };
  }, [userId]);
  return null;
}
