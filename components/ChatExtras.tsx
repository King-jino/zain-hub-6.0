'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { useEffect, useRef, useState } from 'react';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';
import { nativeVoice } from '@/lib/native-recording';

export const EMOJIS = ['❤️', '😂', '👍', '🔥', '😮', '😢'];
export const isAudio = (url?: string | null) => !!url && /\.(webm|m4a|ogg)$/i.test(url);

export function Body({ text }: { text: string }) {
  return <>{text.split(/(@[^\s@،,!?؟:]+)/g).map((part, i) => (part.startsWith('@') ? <b key={i} style={{ textDecoration: 'underline' }}>{part}</b> : part))}</>;
}

/** زر تسجيل: ضغطة للبدء وضغطة للإرسال، بحد أقصى دقيقتين */
export function VoiceButton({ disabled, onDone, onError }: { disabled: boolean; onDone: (f: Blob) => void; onError: (m: string) => void }) {
  const rec = useRef<MediaRecorder | null>(null);
  const cancelled = useRef(false);
  const [secs, setSecs] = useState<number | null>(null);

  useEffect(() => () => { cancelled.current = true; if (rec.current?.state === 'recording') rec.current.stop(); }, []);
  useEffect(() => {
    if (secs === null) return;
    if (secs >= 120) { rec.current?.stop(); return; }
    const t = setTimeout(() => setSecs(secs + 1), 1000);
    return () => clearTimeout(t);
  }, [secs]);

  async function toggle() {
    if (rec.current?.state === 'recording') return rec.current.stop();
    try {
      const native = nativeVoice(120);
      if (native) { const audio = await native; if (audio) onDone(audio); return; }
      const stream = await openStudioMicrophone();
      const r = studioRecorder(stream);
      const chunks: Blob[] = [];
      cancelled.current = false;
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setSecs(null);
        if (!cancelled.current) onDone(new Blob(chunks, { type: r.mimeType.split(';')[0] }));
      };
      rec.current = r; r.start(); setSecs(0);
    } catch { onError('تعذر استخدام الميكروفون، اسمح للموقع باستعماله'); }
  }

  return (
    <>
      {secs !== null && <LocalizedButton type="button" className="iconbtn" aria-label="إلغاء التسجيل" onClick={() => { cancelled.current = true; rec.current?.stop(); }}>✕</LocalizedButton>}
      <button type="button" className="iconbtn" disabled={disabled && secs === null} onClick={toggle} aria-label={secs === null ? 'تسجيل صوتي' : 'إرسال التسجيل'}>
        {secs === null ? '🎤' : `⏹ ${secs}`}
      </button>
    </>
  );
}
