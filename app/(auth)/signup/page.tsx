'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';

export default function Page() {
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ username: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.password.length < 8) return toast.err('كلمة المرور يجب ألا تقل عن 8 أحرف');
    setBusy(true);
    const sb = supabase();
    const { data: problem } = await sb.rpc('check_username', { p_username: f.username });
    if (problem) { setBusy(false); return toast.err(problem as string); }
    const { data, error } = await sb.auth.signUp({
      email: f.email.trim(), password: f.password,
      options: { data: { username: f.username.trim() }, emailRedirectTo: `${location.origin}/` },
    });
    setBusy(false);
    if (error) return toast.err(/registered/i.test(error.message) ? 'هذا البريد مسجل مسبقاً' : /Database error/i.test(error.message) ? 'تعذر إنشاء الحساب، جرّب اسماً مستعاراً آخر' : error.message);
    if (data.session) { router.replace('/'); router.refresh(); } else setSent(true);
  }
  if (sent) return <div className="card stack center"><h2><Localized text={"📧 تحقق من بريدك"} /></h2><p className="muted"><Localized text={"أرسلنا رابط تفعيل إلى"} /> {f.email}. بعد التفعيل سجّل الدخول.</p><Link className="btn" href="/login"><Localized text={"العودة لتسجيل الدخول"} /></Link></div>;
  return (
    <form className="card stack" onSubmit={submit}>
      <div className="center"><div className="logo" style={{ fontSize: '1.6rem' }}><Localized text={"انضم إلى ZAIN7 HUB"} /></div><p className="muted"><Localized text={"احصل على نقاطك الأولى عند أول دخول"} /></p></div>
      <label className="f"><span><Localized text={"الاسم المستعار (فريد)"} /></span><input className="input" required minLength={3} maxLength={20} value={f.username} onChange={set('username')} /></label>
      <label className="f"><span><Localized text={"البريد الإلكتروني"} /></span><input className="input" type="email" required value={f.email} onChange={set('email')} dir="ltr" /></label>
      <label className="f"><span><Localized text={"كلمة المرور (8 أحرف على الأقل)"} /></span><input className="input" type="password" required minLength={8} value={f.password} onChange={set('password')} dir="ltr" autoComplete="new-password" /></label>
      <button className="btn block" disabled={busy}>{busy ? 'جارٍ الإنشاء…' : 'إنشاء الحساب'}</button>
      <p className="muted center"><Localized text={"لدي حساب؟"} /> <Link href="/login" style={{ color: 'var(--primary)' }}><Localized text={"سجّل الدخول"} /></Link></p>
    </form>
  );
}
