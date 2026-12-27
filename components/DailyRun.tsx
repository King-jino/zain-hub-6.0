'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';

type State = {
  me: string; question: { run: string; index: number; text: string; options: string[]; elapsed: number } | null;
  last: { correct: number; ms: number; score: number } | null;
  ranking: { rank: number; user_id: string; username: string; correct: number; ms: number; score: number }[];
};
type Feedback = { correct: boolean; correct_index: number; done: boolean; points: number; chosen: number };
const secs = (ms: number) => (ms / 1000).toFixed(1) + ' ث';

export function DailyRun({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [state, setState] = useState<State | null>(null), [fb, setFb] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false), [time, setTime] = useState(0);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e: any) { toast.err(e.message); }
    finally { setBusy(false); }
  }
  async function load() { const s = await rpc<State>('daily_run_state'); setFb(null); setTime(s.question?.elapsed ?? 0); setState(s); }
  useEffect(() => { void act(load); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const q = state?.question;
  useEffect(() => {
    if (!q || fb) return;
    const from = Date.now() - q.elapsed;
    const t = setInterval(() => setTime(Date.now() - from), 100);
    return () => clearInterval(t);
  }, [q, fb]);
  if (!state) return <div className="card"><button className="btn ghost" disabled={busy} onClick={() => act(load)}>{busy ? <Localized text={"جارٍ التحميل…"} /> : <Localized text={"إعادة المحاولة"} />}</button></div>;
  const pick = (i: number) => act(async () => {
    const r = await rpc<Omit<Feedback, 'chosen'>>('answer_daily_run', { p_run: q!.run, p_index: q!.index, p_choice: i });
    setFb({ ...r, chosen: i });
    if (r.done) { if (r.points > 0) toast.ok(`أنهيت التحدي! +${r.points} نقطة`); onDone(); }
  });
  return <div className="stack">
    <div className="card stack">
      {q ? <>
        <div className="row between"><span className="badge blue"><Localized text={"السؤال"} /> {q.index + 1} / 5</span><b dir="ltr">⏱ {(time / 1000).toFixed(1)}</b></div>
        <h2>{q.text}</h2>
        {q.options.map((o, i) => <button key={i} className={`opt ${fb ? (i === fb.correct_index ? 'good' : i === fb.chosen ? 'bad' : '') : ''}`} disabled={busy || !!fb} onClick={() => pick(i)}>{o}</button>)}
        {fb && <button className="btn" disabled={busy} onClick={() => act(load)}>{fb.done ? 'عرض النتيجة' : 'السؤال التالي ←'}</button>}
      </> : <>
        {state.last && <h2 className="center">{state.last.correct}/5 · {secs(state.last.ms)} · {state.last.score} سكور</h2>}
        <p className="muted">تُمنح النقاط بعد إنهاء الأسئلة الخمسة (مرة في اليوم). أسرع 3 بإجابات كاملة يربحون 100 و60 و30 نقطة.</p>
        <button className="btn block" disabled={busy} onClick={() => act(async () => { await rpc('start_daily_run'); await load(); })}>{state.last ? 'أعد التحدي بأسئلة أخرى' : 'ابدأ التحدي'}</button>
      </>}
    </div>
    {!q && <div className="card stack">
      <h3><Localized text={"🏆 ترتيب اليوم"} /></h3>
      {state.ranking.length === 0 ? <p className="muted"><Localized text={"كن أول من ينهي التحدي"} /></p> : state.ranking.map(r =>
        <div key={r.user_id} className="row between"><span>{r.rank}. {r.user_id === state.me ? <b>{r.username} (أنت)</b> : r.username}</span><span className="muted">{r.correct}/5 · {secs(r.ms)} · {r.score}</span></div>)}
    </div>}
  </div>;
}
