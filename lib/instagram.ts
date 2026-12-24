import 'server-only';
import crypto from 'node:crypto';
import { serviceClient } from '@/lib/supabase/admin';

const GRAPH = 'https://graph.instagram.com/v21.0';
export const igConfigured = () => !!process.env.IG_ACCESS_TOKEN;

type GraphComment = { id: string; text?: string; username?: string; timestamp?: string; from?: { id?: string } };
const lastSync = new Map<string, number>();

/** يجلب تعليقات منشور من Instagram Graph API (حساب المالك فقط) ويخزّنها لاستخدام التحقق. */
export async function syncComments(mediaId: string, minIntervalMs = 15_000) {
  if (!igConfigured()) return { synced: 0, skipped: 'not_configured' as const };
  const last = lastSync.get(mediaId) || 0;
  if (Date.now() - last < minIntervalMs) return { synced: 0, skipped: 'throttled' as const };
  lastSync.set(mediaId, Date.now());

  const rows: any[] = [];
  let url: string | null = `${GRAPH}/${encodeURIComponent(mediaId)}/comments?fields=id,text,username,timestamp,from&limit=100&access_token=${process.env.IG_ACCESS_TOKEN}`;
  for (let page = 0; page < 10 && url; page++) {
    const res: Response = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Instagram API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json: { data?: GraphComment[]; paging?: { next?: string } } = await res.json();
    for (const c of json.data || []) {
      rows.push({ comment_id: c.id, media_id: mediaId, ig_user_id: c.from?.id ?? null, username: c.username ?? null, body: c.text ?? '', commented_at: c.timestamp ?? new Date().toISOString() });
    }
    url = json.paging?.next ?? null;
  }
  if (rows.length) {
    const { error } = await serviceClient().from('ig_comments').upsert(rows, { onConflict: 'comment_id' });
    if (error) throw new Error(error.message);
  }
  return { synced: rows.length };
}

/** تحقق من توقيع Webhook الرسمي من Meta */
export function verifySignature(rawBody: string, header: string | null) {
  const secret = process.env.IG_APP_SECRET;
  if (!secret || !header) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function listRecentMedia() {
  if (!igConfigured()) return null;
  const res = await fetch(`${GRAPH}/me/media?fields=id,caption,permalink,media_type,thumbnail_url,media_url,timestamp&limit=25&access_token=${process.env.IG_ACCESS_TOKEN}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Instagram API ${res.status}`);
  return (await res.json()).data as any[];
}
