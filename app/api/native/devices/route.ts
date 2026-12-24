import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const bearer = (r: Request) => /^Bearer (\S+)$/i.exec(r.headers.get('authorization') || '')?.[1] || '';
const json = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'no-store' }
});

export async function POST(req: Request) {
  try {
    const jwt = bearer(req);
    if (!jwt) return json({ error: 'unauthorized' }, 401);
    const db = serviceClient();
    const { data: { user }, error: authError } = await db.auth.getUser(jwt);
    if (authError || !user) return json({ error: 'unauthorized' }, 401);
    const { count, error: countError } = await db.from('android_devices')
      .select('*', { count: 'exact', head: true }).eq('user_id', user.id);
    if (countError) throw countError;
    if ((count || 0) >= 20) return json({ error: 'device limit reached' }, 429);
    const { data: latest, error: latestError } = await db.from('notifications')
      .select('id').eq('user_id', user.id).order('id', { ascending: false }).limit(1);
    if (latestError) throw latestError;
    const token = randomBytes(32).toString('hex');
    const { error } = await db.from('android_devices').insert({ token_hash: hash(token), user_id: user.id });
    if (error) throw error;
    return json({ token, cursor: String(latest?.[0]?.id || 0) });
  } catch { return json({ error: 'registration failed' }, 500); }
}

async function device(req: Request) {
  const token = bearer(req);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const db = serviceClient();
  const { data, error } = await db.from('android_devices').select('user_id').eq('token_hash', hash(token)).maybeSingle();
  if (error) throw error;
  return data ? { db, userId: data.user_id as string, tokenHash: hash(token) } : null;
}

export async function GET(req: Request) {
  try {
    const d = await device(req);
    if (!d) return json({ error: 'unauthorized' }, 401);
    const after = new URL(req.url).searchParams.get('after') || '0';
    if (!/^\d{1,18}$/.test(after)) return json({ error: 'invalid cursor' }, 400);
    const { data, error } = await d.db.from('notifications').select('id,title,body,link')
      .eq('user_id', d.userId).eq('read', false).neq('kind', 'xp').gt('id', after)
      .order('id', { ascending: true }).limit(50);
    if (error) throw error;
    await d.db.from('android_devices').update({ last_seen_at: new Date().toISOString() }).eq('token_hash', d.tokenHash);
    return json({ notifications: data || [] });
  } catch { return json({ error: 'request failed' }, 500); }
}

export async function DELETE(req: Request) {
  try {
    const d = await device(req);
    if (!d) return json({ error: 'unauthorized' }, 401);
    const { error } = await d.db.from('android_devices').delete().eq('token_hash', d.tokenHash);
    if (error) throw error;
    return json({ ok: true });
  } catch { return json({ error: 'request failed' }, 500); }
}
