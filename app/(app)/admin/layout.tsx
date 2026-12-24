import { AdminNav } from '@/components/AdminNav';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { serverClient } from '@/lib/supabase/server';


export default async function AdminLayout({ children }: { children: ReactNode }) {
  const sb = await serverClient();
  const { data: ok } = await sb.rpc('is_admin');
  if (!ok) redirect('/');      // حماية من جهة الخادم؛ والصلاحيات الفعلية مفروضة في قاعدة البيانات
  return (
    <div className="adm-shell"><AdminNav /><section className="adm-content">{children}</section></div>
  );
}
