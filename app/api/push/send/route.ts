import { NextResponse } from 'next/server';
import webpush from 'web-push';
import { serviceClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

// يستدعيه Supabase Database Webhook عند إضافة إشعار جديد
export async function POST(req: Request) {
  const { PUSH_WEBHOOK_SECRET: secret, NEXT_PUBLIC_VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, NEXT_PUBLIC_SITE_URL: site } = process.env;
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  if (!pub || !priv) return NextResponse.json({ error: 'مفاتيح VAPID غير مضبوطة' }, { status: 500 });

  const n = (await req.json())?.record;
  if (!n?.user_id || n.kind === 'xp') return NextResponse.json({ sent: 0 }); // إشعارات النقاط تبقى داخل الموقع فقط

  const db = serviceClient();
  const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', n.user_id);
  webpush.setVapidDetails(site?.startsWith('https://') ? site : 'mailto:admin@example.com', pub, priv);
  const payload = JSON.stringify({ title: n.title, body: n.body, url: n.link });

  let sent = 0;
  await Promise.all((subs || []).map(async (s: any) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 }); sent++; }
    catch (e: any) { if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); }
  }));
  return NextResponse.json({ sent });
}
