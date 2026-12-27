'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { enhanceRecording } from '@/lib/audio-enhance';

function useUrl(blob: Blob | null) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) { setUrl(''); return; }
    const u = URL.createObjectURL(blob); setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function AudioEnhancer({ original, onSave, disabled }: { original: Blob; onSave: (b: Blob) => void; disabled?: boolean }) {
  const [result, setResult] = useState<{ from: Blob; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  const enhanced = result?.from === original ? result.blob : null;
  const before = useUrl(enhanced ? original : null), after = useUrl(enhanced);
  useEffect(() => { setSaved(false); setError(''); }, [original]);
  async function run() {
    setBusy(true); setError('');
    try { setResult({ from: original, blob: await enhanceRecording(original) }); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحسين الصوت'); }
    finally { setBusy(false); }
  }
  return <div className="stack">
    {!enhanced && <button type="button" className="btn sm ghost" disabled={busy || disabled} onClick={() => void run()}>{busy ? 'جارٍ التحسين…' : '✨ تحسين التسجيل'}</button>}
    {error && <p className="muted" role="alert">{error}</p>}
    {enhanced && <>
      <span className="muted">قبل</span><audio controls src={before || undefined} onPlay={e => e.currentTarget.parentElement?.querySelectorAll('audio').forEach(a => a !== e.currentTarget && a.pause())} />
      <span className="muted"><Localized text={"بعد"} /></span><audio controls src={after || undefined} onPlay={e => e.currentTarget.parentElement?.querySelectorAll('audio').forEach(a => a !== e.currentTarget && a.pause())} />
      <div className="row">
        <button type="button" className="btn sm" disabled={disabled || saved} onClick={() => { onSave(enhanced); setSaved(true); }}>{saved ? '✓ تم اعتمادها' : '💾 حفظ النسخة النهائية'}</button>
        <a className="btn sm ghost" href={after} download="zain-studio.wav"><Localized text={"⬇ تنزيل"} /></a>
      </div>
    </>}
  </div>;
}
