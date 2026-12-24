import 'server-only';
import { createClient } from '@supabase/supabase-js';

type Delivery = { batch_id: string; delivery_id: string; email: string; kind: 'lesson' | 'homework'; title: string; duration_minutes: number };
export async function dispatchAcademyMail() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const api = process.env.RESEND_API_KEY, from = process.env.ACADEMY_MAIL_FROM;
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!url || !key || !api || !from || !site) return { configured:false, processed:0, sent:0 };
  const origin = new URL(site);
  if (origin.protocol !== 'https:' && origin.hostname !== 'localhost') throw new Error('Invalid site URL');
  const sb = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  let sent = 0, processed = 0;
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline && processed < 5000) {
    const { data,error } = await sb.rpc('claim_academy_mail');
    if (error) throw new Error('تعذر قراءة قائمة البريد');
    const rows = (data || []) as Delivery[];
    if (!rows.length) break;
    let ok = false;
    try {
      const messages = rows.map(row => {
        const heading = row.kind === 'lesson' ? 'درس أكاديمي جديد مع واجبه' : 'واجب أكاديمي جديد';
        return {from,to:[row.email],subject:`${heading} | ZAIN7 HUB`,
          text:`${heading}\n${row.title}\nالمدة المقدرة: ${row.duration_minutes} دقيقة\nافتح الأكاديمية: ${new URL('/academy',origin).href}`};
      });
      const response = await fetch('https://api.resend.com/emails/batch',{
        method:'POST', headers:{Authorization:`Bearer ${api}`,'Content-Type':'application/json','Idempotency-Key':`academy/${rows[0].batch_id}`},
        body:JSON.stringify(messages),
        signal:AbortSignal.timeout(10000)
      });
      ok = response.ok;
    } catch { /* Retry through the queue. */ }
    const finished = await sb.rpc('finish_academy_mail',{p_batch:rows[0].batch_id,p_ok:ok});
    processed += rows.length;
    if (!finished.error && ok) sent += rows.length;
    await new Promise(resolve => setTimeout(resolve,600));
  }
  return {configured:true,processed,sent};
}
