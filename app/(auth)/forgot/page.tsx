'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';

export default function Page() {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/reset-password` });
    setBusy(false);
    if (error) return toast.err(error.message);
    setSent(true);
  }
  if (sent) return <div className="card stack center"><h2>📧 تم الإرسال</h2><p className="muted">إن كان البريد مسجلاً فستصلك رسالة لاستعادة كلمة المرور.</p><Link className="btn" href="/login">رجوع</Link></div>;
  return (
    <form className="card stack" onSubmit={submit}>
      <h2>استعادة كلمة المرور</h2>
      <label className="f"><span>البريد الإلكتروني</span><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" /></label>
      <button className="btn block" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'أرسل رابط الاستعادة'}</button>
      <Link href="/login" className="muted center">رجوع</Link>
    </form>
  );
}
