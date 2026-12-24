import 'server-only';
import { createClient } from '@supabase/supabase-js';

// عميل بصلاحيات كاملة — يُستخدم في مسارات الخادم فقط (Webhook / مزامنة التعليقات)
export function serviceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY غير مضبوط');
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
}
