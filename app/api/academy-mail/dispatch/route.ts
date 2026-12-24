import { dispatchAcademyMail } from '@/lib/academy-mail';
import { serverClient } from '@/lib/supabase/server';
export const maxDuration = 60;
export async function POST() {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  const { data: admin } = user ? await sb.rpc('is_admin') : {data:false};
  if (!admin) return Response.json({error:'Unauthorized'},{status:403});
  try { return Response.json(await dispatchAcademyMail()); }
  catch { return Response.json({error:'تعذر إرسال البريد'},{status:500}); }
}
