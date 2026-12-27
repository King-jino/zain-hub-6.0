'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { LevelsAdmin } from '@/components/LevelsAdmin';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Skeletons } from '@/components/Ui';
import type { Settings, WheelPrize } from '@/lib/util';
import { SoundAssetAdmin } from '@/components/SoundSettings';
import Link from 'next/link';
import { CinemaRewardAdmin } from '@/components/CinemaRewardAdmin';
import { LevelAudioAdmin } from '@/components/LevelAudioAdmin';
import { LuckBoxAdmin } from '@/components/LuckBoxAdmin';

const XP_LABELS: Record<string, string> = { daily_login: 'تسجيل الدخول اليومي', daily_challenge: 'حل تحدي اليوم', contest_win: 'الفوز بمسابقة', special_challenge: 'المشاركة في تحدٍ خاص' };

export default function Page() {
  const { settings, refresh } = useMe();
  const toast = useToast();
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => { if (settings) setS(JSON.parse(JSON.stringify(settings))); }, [settings]);
  if (!s) return <Skeletons />;

  async function save(key: keyof Settings) {
    if (key === 'wheel') {
      const total = s!.wheel.prizes.reduce((a, p) => a + Number(p.weight), 0);
      if (total <= 0) return toast.err('مجموع أوزان الجوائز يجب أن يكون أكبر من صفر');
    }
    const { error } = await supabase().from('settings').upsert({ key, value: s![key] as any, updated_at: new Date().toISOString() });
    error ? toast.err(error.message) : (toast.ok('تم الحفظ'), refresh());
  }
  const num = (v: string) => Math.max(0, Number(v) || 0);
  const total = s.wheel.prizes.reduce((a, p) => a + Number(p.weight), 0) || 1;

  return (
    <>
      <h1><Localized text={"⚙️ الإعدادات"} /></h1>
      <section className="card stack"><h2><Localized text={"قيم النقاط"} /></h2>
        <div className="grid">{Object.entries(XP_LABELS).map(([k, l]) => (
          <div key={k} className="stack"><label className="f"><span>{l}</span><input className="input" type="number" min={0} value={s.xp[k] ?? 0} onChange={(e) => setS({ ...s, xp: { ...s.xp, [k]: num(e.target.value) } })} /></label>
            {k !== 'contest_win' && <label className="f"><span><Localized text={"الحد اليومي (فارغ = بلا حد)"} /></span><input className="input" type="number" min={0} value={s.daily_caps[k] ?? ''} onChange={(e) => { const c = { ...s.daily_caps }; e.target.value === '' ? delete c[k] : (c[k] = num(e.target.value)); setS({ ...s, daily_caps: c }); }} /></label>}</div>))}</div>
        <p className="muted">ملاحظة: نقاط كل مهمة تُحدَّد عند إنشائها، وهذه القيم هي الافتراضية المقترحة. الحد اليومي يُطبَّق عند منح النقاط لكل نوع نشاط.</p>
        <div className="row"><button className="btn" onClick={async () => { await save('xp'); await save('daily_caps'); }}><Localized text={"حفظ"} /></button></div></section>

      <section className="card stack"><h2><Localized text={"🎡 عجلة الحظ"} /></h2>
        <div className="row"><label className="f grow"><span><Localized text={"سعر المحاولة"} /></span><input className="input" type="number" min={0} value={s.wheel.cost} onChange={(e) => setS({ ...s, wheel: { ...s.wheel, cost: num(e.target.value) } })} /></label>
          <label className="f grow"><span><Localized text={"محاولات مجانية يومياً"} /></span><input className="input" type="number" min={0} value={s.wheel.free_per_day} onChange={(e) => setS({ ...s, wheel: { ...s.wheel, free_per_day: num(e.target.value) } })} /></label>
          <label className="f grow"><span><Localized text={"الحد الأقصى يومياً"} /></span><input className="input" type="number" min={1} value={s.wheel.max_per_day} onChange={(e) => setS({ ...s, wheel: { ...s.wheel, max_per_day: num(e.target.value) } })} /></label></div>
        {s.wheel.prizes.map((p: WheelPrize, i: number) => (
          <div key={i} className="row"><input className="input grow" value={p.label} onChange={(e) => { const pr = [...s.wheel.prizes]; pr[i] = { ...p, label: e.target.value }; setS({ ...s, wheel: { ...s.wheel, prizes: pr } }); }} />
            <LocalizedInput className="input" style={{ width: 90 }} type="number" min={0} title="النقاط" value={p.xp} onChange={(e) => { const pr = [...s.wheel.prizes]; pr[i] = { ...p, xp: num(e.target.value) }; setS({ ...s, wheel: { ...s.wheel, prizes: pr } }); }} />
            <LocalizedInput className="input" style={{ width: 90 }} type="number" min={0} title="الوزن" value={p.weight} onChange={(e) => { const pr = [...s.wheel.prizes]; pr[i] = { ...p, weight: num(e.target.value) }; setS({ ...s, wheel: { ...s.wheel, prizes: pr } }); }} />
            <span className="badge">{Math.round((Number(p.weight) / total) * 100)}%</span>
            <button className="btn sm danger" disabled={s.wheel.prizes.length <= 2} onClick={() => setS({ ...s, wheel: { ...s.wheel, prizes: s.wheel.prizes.filter((_, j) => j !== i) } })}>✕</button></div>))}
        <p className="muted"><Localized text={"الأعمدة: الاسم — النقاط — الوزن (الاحتمال النسبي). القيمة المتوقعة لكل لفّة:"} /> {(s.wheel.prizes.reduce((a, p) => a + p.xp * p.weight, 0) / total).toFixed(2)} <Localized text={"نقطة."} /></p>
        <div className="row"><button className="btn sm ghost" onClick={() => setS({ ...s, wheel: { ...s.wheel, prizes: [...s.wheel.prizes, { label: '+? نقاط', xp: 5, weight: 10 }] } })}><Localized text={"+ جائزة"} /></button><button className="btn" onClick={() => save('wheel')}><Localized text={"حفظ العجلة"} /></button></div></section>

      <LevelsAdmin />
      <LuckBoxAdmin />
      <CinemaRewardAdmin />
      <LevelAudioAdmin />
      <SoundAssetAdmin />
      <Link href="/admin/guide" className="btn ghost"><Localized text={"إدارة المرشد التعليمي"} /></Link>

    </>
  );
}
