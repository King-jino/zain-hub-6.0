import { serverClient } from '@/lib/supabase/server';
export async function GET() {
  const sb=await serverClient();
  const {data:{user}}=await sb.auth.getUser();
  const {data:admin}=user?await sb.rpc('is_admin'):{data:false};
  if (!admin) return Response.json({error:'Unauthorized'},{status:403});
  const names=['RESEND_API_KEY','ACADEMY_MAIL_FROM','SUPABASE_SERVICE_ROLE_KEY','NEXT_PUBLIC_SITE_URL','CRON_SECRET'] as const;
  return Response.json({missing:names.filter(n=>!process.env[n])});
}
