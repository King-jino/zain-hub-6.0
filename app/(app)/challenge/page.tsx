'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtDate, rpc } from '@/lib/util';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { DailyRun } from '@/components/DailyRun';
import { Empty, Skeletons } from '@/components/Ui';

type Ch = { id: string; kind: string; question: string; media_url: string | null; options: string[]; xp: number; ends_at?: string | null };
type Result = { chosen: number; correct: boolean; correct_index: number; xp: number; explanation?: string | null };
const KIND: Record<string, string> = { trivia: 'سؤال أنمي', voice: 'خمّن الصوت', anime_name: 'خمّن الأنمي', quote: 'أكمل الجملة', dubbing: 'دوبلاج', quick: 'مسابقة سريعة' };

function Challenge({ ch, initial, onAnswered }: { ch: Ch; initial: Result | null; onAnswered: () => void }) {
  const toast = useToast();
  const [res, setRes] = useState<Result | null>(initial);
  const [busy, setBusy] = useState(false);
  async function pick(i: number) {
    setBusy(true);
    try {
      const r = await rpc<{ correct: boolean; correct_index: number; xp: number; explanation: string | null }>('answer_challenge', { p_challenge: ch.id, p_choice: i });
      setRes({ chosen: i, ...r }); r.correct ? toast.ok(`إجابة صحيحة! +${r.xp} نقاط 🎉`) : toast.err('إجابة خاطئة'); onAnswered();
    } catch (e: any) { toast.err(e.message); }
    setBusy(false);
  }
  return (
    <div className="card stack">
      <div className="row between"><span className="badge blue">{KIND[ch.kind] || 'تحدٍ'}</span><span className="xp">+{ch.xp} ⭐</span></div>
      <h2>{ch.question}</h2>
      {ch.media_url && (/\.(mp3|wav|ogg|m4a)(\?|$)/i.test(ch.media_url) ? <audio controls src={ch.media_url} style={{ width: '100%' }} /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={ch.media_url} alt="" style={{ width: '100%', borderRadius: 14 }} />)}
      <div className="stack">
        {ch.options.map((o, i) => {
          const cls = res ? (i === res.correct_index ? 'good' : i === res.chosen ? 'bad' : '') : '';
          return <button key={i} className={`opt ${cls}`} disabled={!!res || busy} onClick={() => pick(i)}>{o}{res && i === res.correct_index && ' ✓'}</button>;
        })}
      </div>
      {res && <div className="card"><b>{res.correct ? '✅ أحسنت!' : '❌ المحاولة انتهت'}</b> {res.xp > 0 && <span className="xp">+{res.xp}</span>}{res.explanation && <p className="muted">{res.explanation}</p>}</div>}
    </div>
  );
}

export default function ChallengePage() {
  const { refresh } = useMe();
  const [daily, setDaily] = useState<any | undefined>(undefined);
  const [specials, setSpecials] = useState<{ ch: Ch; res: Result | null }[] | null>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    setDaily(await rpc('get_daily_challenge').catch(() => null));
    const now = new Date().toISOString();
    const [{ data: ch }, { data: at }] = await Promise.all([
      sb.from('challenges').select('id,kind,question,media_url,options,xp,ends_at,starts_at').eq('category', 'special').eq('active', true).order('created_at', { ascending: false }).limit(10),
      sb.from('challenge_attempts').select('challenge_id,chosen,correct,xp_awarded'),
    ]);
    const att = new Map((at || []).map((a: any) => [a.challenge_id, a]));
    setSpecials((ch || []).filter((c: any) => (!c.ends_at || c.ends_at > now) && (!c.starts_at || c.starts_at <= now)).map((c: any) => {
      const a: any = att.get(c.id);
      return { ch: c, res: a ? { chosen: a.chosen, correct: a.correct, xp: a.xp_awarded, correct_index: -1 } : null };
    }));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div><h1><Localized text={"🧠 تحدي اليوم"} /></h1><p className="muted"><Localized text={"خمسة أسئلة، والأسرع والأدق يتصدر"} /></p></div>
      <DailyRun onDone={refresh} />
      {daily && <Challenge key={daily.id} ch={{ ...daily, options: daily.options }} onAnswered={refresh}
          initial={daily.attempt ? { chosen: daily.attempt.chosen, correct: daily.attempt.correct, xp: daily.attempt.xp, correct_index: daily.correct_index, explanation: daily.explanation } : null} />}
      <h2><Localized text={"🎯 تحديات خاصة ومسابقات"} /></h2>
      {!specials ? <Skeletons n={1} /> : specials.length === 0 ? <Empty icon="🎪" title="لا توجد تحديات خاصة حالياً" /> : specials.map((s) => (
        <div key={s.ch.id}>{s.ch.ends_at && <p className="muted"><Localized text={"تنتهي في"} /> {fmtDate(s.ch.ends_at)}</p>}<Challenge ch={s.ch} initial={s.res} onAnswered={() => { refresh(); }} /></div>
      ))}
    </>
  );
}
