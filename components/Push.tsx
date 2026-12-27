'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const toBytes = (s: string) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function current() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) || null;
}
/** يُستدعى عند الإيقاف أو الخروج، حتى لا تصل إشعارات الحساب لهذا الجهاز */
export async function disablePush() {
  try {
    const sub = await current();
    if (!sub) return;
    await supabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch {}
}

export function PushButton() {
  const toast = useToast();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { current().then((s) => setOn(!!s)).catch(() => setOn(false)); }, []);

  async function enable() {
    try {
      if (!supported()) return toast.err('متصفحك لا يدعم الإشعارات. على آيفون ثبّت التطبيق أولاً');
      if (!PUBLIC_KEY) return toast.err('مفتاح الإشعارات غير مضبوط في Vercel');
      if ((await Notification.requestPermission()) !== 'granted') return toast.err('لم تسمح بالإشعارات، فعّلها من إعدادات الهاتف');
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(PUBLIC_KEY) });
      const j = sub.toJSON();
      await rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth });
      setOn(true); toast.ok('تم تفعيل إشعارات الهاتف');
    } catch (e: any) { toast.err(e.message); }
  }

  if (on === null) return null;
  return on
    ? <button className="btn sm ghost" onClick={async () => { await disablePush(); setOn(false); }}><Localized text={"إيقاف إشعارات الهاتف"} /></button>
    : <button className="btn sm" onClick={enable}><Localized text={"🔔 تفعيل إشعارات الهاتف"} /></button>;
}
