'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { FRAMES, expNeeded, fmtNum, rpc, type Settings } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { LvBadge } from './LvBadge';

type Key = 'level_curve' | 'exp' | 'exp_caps' | 'exp_rules';
const GROUPS: [Key, string, [string, string][]][] = [
  ['level_curve', 'المنحنى', [['base', 'EXP لأول Level'], ['step', 'الزيادة لكل Level']]],
  ['exp', 'EXP لكل نشاط', [['daily_login', 'الدخول اليومي'], ['daily_challenge', 'تحدي اليوم'], ['special_challenge', 'تحدي خاص'], ['contest_win', 'الفوز بمسابقة'], ['chat', 'رسالة دردشة']]],
  ['exp_caps', 'السقف اليومي', [['chat', 'سقف EXP الدردشة']]],
  ['exp_rules', 'القيود', [['shop_weekly_cap', 'سقف شراء EXP أسبوعياً'], ['chat_cooldown_seconds', 'مهلة الدردشة (ثانية)'], ['chat_min_length', 'أقل طول للرسالة']]],
];
type R = { level: number; title: string | null; points: number; frame: string | null };
const blank = { level: '', title: '', points: '', frame: '' };

export function LevelsAdmin() {
  const { settings, refresh } = useMe();
  const toast = useToast();
  const [s, setS] = useState<Pick<Settings, Key> | null>(null);
  const [rows, setRows] = useState<R[]>([]);
  const [f, setF] = useState(blank);
  useEffect(() => { if (settings?.level_curve) setS(settings); }, [settings]);
  const load = useCallback(async () => { const { data } = await supabase().from('level_rewards').select('*').order('level'); setRows((data as R[]) || []); }, []);
  useEffect(() => { load(); }, [load]);

  // يعيد حساب Level الأعضاء ويمنح الجوائز المستحقة
  const recalc = () => rpc('admin_recalc_levels').then(() => toast.ok('تم الحفظ')).catch((e) => toast.err(e.message));
  async function saveCfg() {
    if (!s || !(s.level_curve.base > 0)) return toast.err('EXP أول Level يجب أن يكون أكبر من صفر');
    const { error } = await supabase().from('settings').upsert(GROUPS.map(([key]) => ({ key, value: s[key], updated_at: new Date().toISOString() })));
    if (error) return toast.err(error.message);
    await recalc(); refresh();
  }
  async function add() {
    const level = Number(f.level);
    if (!Number.isInteger(level) || level < 1 || level > 100) return toast.err('Level بين 1 و100');
    const { error } = await supabase().from('level_rewards').upsert({ level, title: f.title.trim() || null, frame: f.frame || null, points: Math.max(0, Math.floor(Number(f.points) || 0)) });
    if (error) return toast.err(error.message);
    setF(blank); await recalc(); load();
  }
  if (!s) return null;
  return (
    <section className="card stack"><h2>🚀 Levels و EXP</h2>
      {GROUPS.map(([key, title, fields]) => (
        <div key={key} className="stack"><h3>{title}</h3>
          {fields.map(([k, label]) => <label key={k} className="f"><span>{label}</span><input className="input" type="number" min={0} value={(s[key] as Record<string, number>)?.[k] ?? 0}
            onChange={(e) => setS({ ...s, [key]: { ...s[key], [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) } })} /></label>)}
        </div>
      ))}
      <p className="muted">Level 10 يحتاج {fmtNum(expNeeded(s.level_curve, 10))} EXP، وLevel 100 يحتاج {fmtNum(expNeeded(s.level_curve, 100))}.</p>
      <button className="btn" onClick={saveCfg}><Localized text={"حفظ إعدادات EXP"} /></button>
      <h3><Localized text={"ألقاب وجوائز الـ Levels"} /></h3>
      {rows.map((r) => <div key={r.level} className="list-row"><LvBadge level={r.level} /><span className="grow">{r.title || '—'} · {r.points} ⭐{r.frame ? ` · إطار ${FRAMES[r.frame]}` : ''}</span>
        <button className="btn sm danger" onClick={async () => { const { error } = await supabase().from('level_rewards').delete().eq('level', r.level); if (error) toast.err(error.message); load(); }}><Localized text={"حذف"} /></button></div>)}
      <input className="input" type="number" placeholder="Level (1-100)" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} />
      <LocalizedInput className="input" placeholder="اللقب" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <LocalizedInput className="input" type="number" placeholder="الجائزة بالنقاط" value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} />
      <select className="input" value={f.frame} onChange={(e) => setF({ ...f, frame: e.target.value })}><option value=""><Localized text={"بدون إطار"} /></option>{Object.entries(FRAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <button className="btn ghost" onClick={add}><Localized text={"إضافة / تعديل"} /></button>
    </section>
  );
}
