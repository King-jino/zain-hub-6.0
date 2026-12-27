'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from '@/components/Ui';

type Prefs = { bg: string; size: number; image?: string };
const BACKGROUNDS: Record<string, { label: string; css: string }> = {
  default: { label: 'الافتراضي', css: 'var(--card)' },
  night: { label: 'ليل أزرق', css: 'linear-gradient(160deg, #020617, #0b2a6b 60%, #020617)' },
  violet: { label: 'بنفسجي', css: 'linear-gradient(160deg, #12062b, #4c1d95 65%, #12062b)' },
  forest: { label: 'غابة', css: 'linear-gradient(160deg, #02120c, #065f46 65%, #02120c)' },
  sunset: { label: 'غروب', css: 'linear-gradient(160deg, #1f0a14, #9f1239 60%, #1f0a14)' },
};
const SIZES = [['صغير', 13], ['متوسط', 14.5], ['كبير', 16]] as const;
const KEY = 'chat-prefs';

/** تفضيلات الشات محفوظة على جهاز المستخدم فقط */
export function useChatPrefs() {
  const [prefs, set] = useState<Prefs>({ bg: 'default', size: 14.5 });
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (v) set((p) => ({ ...p, ...JSON.parse(v) })); } catch {} }, []);
  const setPrefs = (p: Prefs) => { set(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} };
  const background = prefs.bg === 'image' && prefs.image
    ? `linear-gradient(rgba(2,6,23,.45), rgba(2,6,23,.45)), url(${prefs.image}) center / cover`
    : (BACKGROUNDS[prefs.bg] || BACKGROUNDS.default).css;
  return { prefs, setPrefs, background };
}

export function ChatSettings({ prefs, onChange, onClose, onError, children }: { prefs: Prefs; onChange: (p: Prefs) => void; onClose: () => void; onError: (m: string) => void; children?:ReactNode }) {
  async function pick(file?: File) {
    if (!file) return;
    try {
      const img = await createImageBitmap(file);
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      onChange({ ...prefs, bg: 'image', image: c.toDataURL('image/jpeg', 0.75) });
    } catch { onError('تعذر قراءة الصورة'); }
  }
  return (
    <Modal title="إعدادات الشات" onClose={onClose}>
      {children}
      <b><Localized text={"الخلفية"} /></b>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {Object.entries(BACKGROUNDS).map(([k, v]) => (
          <button key={k} type="button" onClick={() => onChange({ ...prefs, bg: k })} style={{ height: 72, borderRadius: 14, cursor: 'pointer', background: v.css, color: k === 'default' ? 'var(--text)' : '#fff', border: prefs.bg === k ? '2px solid var(--accent)' : '1px solid var(--line)' }}>{v.label}</button>
        ))}
        <label style={{ height: 72, borderRadius: 14, cursor: 'pointer', display: 'grid', placeItems: 'center', border: prefs.bg === 'image' ? '2px solid var(--accent)' : '1px dashed var(--line)' }}>
          <Localized text={"🖼️ من جهازي"} /><input type="file" hidden accept="image/*" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
      </div>
      <b><Localized text={"حجم الخط"} /></b>
      <div className="row">{SIZES.map(([label, n]) => <button key={n} type="button" className={`btn sm grow ${prefs.size === n ? '' : 'ghost'}`} onClick={() => onChange({ ...prefs, size: n })}>{label}</button>)}</div>
    </Modal>
  );
}
