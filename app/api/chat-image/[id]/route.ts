import { serverClient } from '@/lib/supabase/server';
import { serviceClient } from '@/lib/supabase/admin';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return Response.json({ error:'صورة غير صالحة' }, { status:400 });
  const sb = await serverClient();
  const { data:{user} } = await sb.auth.getUser();
  if (!user) return Response.json({ error:'سجّل الدخول أولاً' }, { status:401 });
  let storage:ReturnType<typeof serviceClient>;
  try { storage=serviceClient(); } catch { return Response.json({error:'إعداد تخزين الصور غير متاح'},{status:503}); }
  const { data:path, error } = await sb.rpc('claim_chat_image', { p_message:id });
  if (error || !path) return Response.json({ error:error?.message || 'الصورة غير متاحة' }, { status:403 });
  try {
    const { data, error:downloadError } = await storage.storage.from('chat-once').download(path);
    if (downloadError || !data) return Response.json({ error:'تعذر تحميل الصورة' }, { status:502 });
    return new Response(data, { headers:{ 'Content-Type':data.type || 'application/octet-stream',
      'Cache-Control':'private, no-store, max-age=0', 'X-Content-Type-Options':'nosniff' } });
  } catch {
    return Response.json({ error:'تعذر تحميل الصورة' }, { status:503 });
  }
}
