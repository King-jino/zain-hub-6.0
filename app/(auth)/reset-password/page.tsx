'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useToast } from '@/components/Toast';

export default function Page() {
  const router = useRouter();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }: any) => setReady(!!data.session));
    const { data: sub } = sb.auth.onAuthStateChange((ev: string, s: unknown) => { if (ev === 'PASSWORD_RECOVERY' || s) setReady(true); });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return toast.err('كلمة المرور يجب ألا تقل عن 8 أحرف');
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return toast.err(error.message);
    toast.ok('تم تغيير كلمة المرور'); router.replace('/'); router.refresh();
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <h2><Localized text={"كلمة مرور جديدة"} /></h2>
      {!ready && <p className="muted"><Localized text={"افتح هذه الصفحة من الرابط الذي وصلك عبر البريد."} /></p>}
      <label className="f"><span><Localized text={"كلمة المرور الجديدة"} /></span><input className="input" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} dir="ltr" autoComplete="new-password" /></label>
      <button className="btn block" disabled={busy || !ready}><Localized text={"حفظ"} /></button>
    </form>
  );
}
