'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

export const RARE_CODES = ['aurora', 'amethyst', 'emerald', 'solar', 'celestial'];
export const RARE_NAMES: Record<string, string> = {
  aurora: 'الشفق النادر', amethyst: 'تاج الأرجوان', emerald: 'حارس الزمرد',
  solar: 'الإمبراطور الشمسي', celestial: 'الخلود السماوي',
};
type Style = { code: string; name: string; min_level: number; description: string };

export function RareStyles({ userId, level, equipped, admin = false, onEquipped }: {
  userId: string; level: number; equipped?: string | null; admin?: boolean; onEquipped?: () => Promise<void>;
}) {
  const toast = useToast();
  const [styles, setStyles] = useState<Style[] | null>(null);
  const [grants, setGrants] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const [{ data: s, error: e }, { data: g, error: ge }] = await Promise.all([
      supabase().from('rare_profile_styles').select('*').order('min_level'),
      supabase().from('rare_profile_grants').select('style_code').eq('user_id', userId),
    ]);
    setError(!!e || !!ge); setStyles((s as Style[]) || []);
    setGrants((g || []).map((r: { style_code: string }) => r.style_code));
  }, [userId]);
  useEffect(() => { void load(); }, [load]);

  async function change(code: string | null, grant?: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (admin && code) {
        await rpc('admin_rare_style', { p_user: userId, p_style: code, p_grant: grant });
        toast.ok(grant ? 'تم منح التخصيص' : 'تم سحب التخصيص');
      } else {
        await rpc('equip_rare_style', { p_style: code });
        await onEquipped?.(); toast.ok('تم حفظ التخصيص');
      }
      await load();
    } catch (e: any) { toast.err(e.message); }
    finally { setBusy(false); }
  }
  return <div className="stack">
    <h3>{admin ? 'منح التخصيصات النادرة' : <Localized text={"التخصيصات النادرة"} />}</h3>
    {error ? <p className="muted"><Localized text={"تعذر تحميل التخصيصات."} /></p> : !styles ? <p className="muted"><Localized text={"جارٍ التحميل…"} /></p> : <>
      {!admin && <p className="muted"><Localized text={"تُفتح التخصيصات عند بلوغ المستوى المطلوب ومنحها من الإدارة."} /></p>}
      {styles.map(s => {
        const granted = grants.includes(s.code), eligible = level >= s.min_level;
        return <div key={s.code} className={`rare-option rare-${s.code}`}>
          <div className="grow"><b>✦ {s.name}</b><p className="muted">{s.description} <Localized text={"· المستوى"} /> {s.min_level}</p>
            <small>{granted ? 'ممنوح' : eligible ? 'بانتظار منح الإدارة' : '🔒 المستوى غير مكتمل'}</small></div>
          {admin ? <button className="btn sm ghost" disabled={busy || (!granted && !eligible)} onClick={() => change(s.code, !granted)}>{granted ? 'سحب' : 'منح'}</button> :
            <button className="btn sm ghost" disabled={busy || !granted || !eligible || equipped === s.code} onClick={() => change(s.code)}>{equipped === s.code ? 'مستخدم' : 'استخدام'}</button>}
        </div>;
      })}
      {!admin && equipped && <button className="btn sm ghost" disabled={busy} onClick={() => change(null)}><Localized text={"إزالة التخصيص النادر"} /></button>}
    </>}
  </div>;
}
