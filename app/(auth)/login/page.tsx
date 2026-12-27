'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';

function Form() {
  const router = useRouter();
  const next = useSearchParams().get('next') || '/';
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) return toast.err(/Invalid login/i.test(error.message) ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة' : /confirm/i.test(error.message) ? 'فعّل بريدك الإلكتروني أولاً من الرسالة المرسلة إليك' : error.message);
    router.replace(next.startsWith('/') && !next.startsWith('//') ? next : '/');
    router.refresh();
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <div className="center"><div className="logo" style={{ fontSize: '1.9rem' }}>ZAIN7 HUB</div><p className="muted">مجتمع متابعي @zain7_va</p></div>
      <label className="f"><span><Localized text={"البريد الإلكتروني"} /></span><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" /></label>
      <label className="f"><span><Localized text={"كلمة المرور"} /></span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" /></label>
      <button className="btn block" disabled={busy}>{busy ? 'جارٍ الدخول…' : <Localized text={"تسجيل الدخول"} />}</button>
      <div className="row between"><Link href="/forgot" className="muted"><Localized text={"نسيت كلمة المرور؟"} /></Link><Link href="/signup" className="muted"><Localized text={"إنشاء حساب جديد"} /></Link></div>
    </form>
  );
}
export default function Page() { return <Suspense><Form /></Suspense>; }
