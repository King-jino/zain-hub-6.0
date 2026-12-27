'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { useToast } from './Toast';
import { AudioEnhancer } from './AudioEnhancer';
import { openStudioMicrophone, studioRecorder } from '@/lib/recording';

export type Clip = { video_url: string; music_url: string; script: string | null };

// كل سطر في النص: 0:05 الجملة
const lines = (s: string | null) => (s || '').split('\n').filter((l) => l.trim()).map((l) => {
  const m = l.match(/^\s*(\d+):(\d\d)\s*(.*)$/);
  return m ? { at: Number(m[1]) * 60 + Number(m[2]), text: m[3] } : { at: 0, text: l };
});

/** onTake غير ممرر = معاينة فقط (للمدير) */
export function DubRoom({ clip, take, offset, onOffset, onTake }: { clip: Clip; take: string; offset: number; onOffset?: (n: number) => void; onTake?: (b: Blob) => void }) {
  const toast = useToast();
  const video = useRef<HTMLVideoElement>(null), music = useRef<HTMLAudioElement>(null), voice = useRef<HTMLAudioElement>(null);
  const rec = useRef<MediaRecorder | null>(null), delay = useRef<ReturnType<typeof setTimeout> | null>(null), alive = useRef(true);
  const [mode, setMode] = useState<'idle' | 'count' | 'rec'>('idle');
  const [count, setCount] = useState(3);
  const [time, setTime] = useState(0);
  const [raw, setRaw] = useState<Blob | null>(null);
  const keep = (b: Blob) => { setRaw(b); onTake?.(b); };
  const script = lines(clip.script);
  const current = script.reduce((c, l, i) => (l.at <= time ? i : c), -1);

  function halt() {
    if (delay.current) clearTimeout(delay.current);
    [video, music, voice].forEach((r) => r.current?.pause());
    if (rec.current?.state === 'recording') rec.current.stop();
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false; halt(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function original() { halt(); const v = video.current!; v.muted = false; v.currentTime = 0; v.play(); }
  function result() {
    halt();
    const v = video.current!, m = music.current!, t = voice.current!;
    v.muted = true; v.currentTime = 0; m.currentTime = 0; t.currentTime = Math.max(0, offset / 1000);
    v.play(); m.play();
    if (offset >= 0) t.play(); else delay.current = setTimeout(() => t.play(), -offset);
  }
  async function record() {
    halt();
    const v = video.current!, m = music.current!;
    // تفعيل التشغيل ضمن لمسة المستخدم (ضروري في iPhone)
    v.muted = true; [v, m].forEach((x) => { x.play().then(() => x.pause()).catch(() => {}); });
    let stream: MediaStream;
    try { stream = await openStudioMicrophone(); } catch { return toast.err('تعذر الوصول إلى الميكروفون'); }
    setMode('count');
    for (let i = 3; i > 0 && alive.current; i--) { setCount(i); await new Promise((r) => setTimeout(r, 800)); }
    const stopMic = () => stream.getTracks().forEach((t) => t.stop());
    if (!alive.current) return stopMic();
    const r = studioRecorder(stream), chunks: Blob[] = [];
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => { stopMic(); if (!alive.current) return; setMode('idle'); keep(new Blob(chunks, { type: r.mimeType.split(';')[0] })); };
    rec.current = r; v.currentTime = 0; m.currentTime = 0;
    try { await Promise.all([v.play(), m.play()]); r.start(); setMode('rec'); } catch { stopMic(); setMode('idle'); toast.err('تعذر تشغيل المقطع'); }
  }
  return (
    <div className="stack">
      <video ref={video} src={clip.video_url} playsInline preload="auto" onTimeUpdate={(e) => { setTime(e.currentTarget.currentTime); if (e.currentTarget.currentTime >= 60) halt(); }} onEnded={halt} style={{ width: '100%', maxHeight: '45dvh', borderRadius: 14, background: '#000' }} />
      <audio ref={music} src={clip.music_url} preload="auto" /><audio ref={voice} src={take || undefined} preload="auto" />
      {mode === 'count' && <h1 className="center">{count}</h1>}
      {script.length > 0 && <div className="card center" style={{ fontSize: '1.15rem' }}><b>{script[Math.max(0, current)].text}</b><p className="muted">{script[current + 1]?.text}</p></div>}
      <div className="row">
        <button className="btn ghost grow" disabled={mode !== 'idle'} onClick={original}>▶ الأصلي</button>
        {onTake && (mode === 'rec' ? <button className="btn danger grow" onClick={halt}>⏹ إنهاء</button> : <button className="btn grow" disabled={mode === 'count'} onClick={record}><Localized text={"🎙️ دبلج الآن"} /></button>)}
        {take && <button className="btn ghost grow" disabled={mode !== 'idle'} onClick={result}><Localized text={"🎬 النتيجة"} /></button>}
      </div>
      {onTake && <>
        <p className="muted">🎧 استعمل سماعات. أو سجّل خارج التطبيق على الموسيقى ثم ارفع صوتك.</p>
        <a className="btn ghost" href={`${clip.music_url}?download`}><Localized text={"⬇ تنزيل الموسيقى"} /></a>
        <label className="f"><span><Localized text={"رفع تسجيلي"} /></span><input className="input" type="file" accept="audio/*" onChange={(e) => e.target.files?.[0] && keep(e.target.files[0])} /></label>
      </>}
      {onTake && take && raw && <AudioEnhancer original={raw} disabled={mode !== 'idle'} onSave={onTake} />}
      {take && onOffset && <label className="f"><span><Localized text={"ضبط التزامن:"} /> {offset} <Localized text={"ms (زدها إن تأخر صوتك)"} /></span><input type="range" dir="ltr" min={-500} max={500} step={20} value={offset} onChange={(e) => onOffset(Number(e.target.value))} /></label>}
    </div>
  );
}
