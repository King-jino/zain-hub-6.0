import { dispatchAcademyMail } from '@/lib/academy-mail';
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({error:'Unauthorized'},{status:401});
  try { return Response.json(await dispatchAcademyMail()); }
  catch { return Response.json({error:'تعذر إرسال البريد'},{status:500}); }
}
