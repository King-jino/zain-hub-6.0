'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtDate, rpc, uploadTo } from '@/lib/util';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Modal, Skeletons } from '@/components/Ui';

const KINDS: Record<string, string> = { trivia: 'سؤال أنمي', voice: 'تخمين صوت', anime_name: 'تخمين اسم أنمي', quote: 'إكمال جملة', dubbing: 'دوبلاج', quick: 'مسابقة قصيرة' };
const today = () => new Date().toLocaleDateString('en-CA');
const blank = { category: 'daily', kind: 'trivia', question: '', media_url: '', options: ['', '', '', ''], correct: 0, explanation: '', xp: '10', active_date: today(), ends_at: '' };

export default function Page() {
  const { settings } = useMe();
  const toast = useToast();
  const [list, setList] = useState<any[] | null>(null);
  const [f, setF] = useState<typeof blank | null>(null);
  const [winners, setWinners] = useState<{ ch: any; rows: any[] } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from('challenges').select('*, challenge_answers(correct_index), challenge_attempts(count)').order('created_at', { ascending: false }).limit(60);
    setList(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!f) return;
    const options = f.options.map((o) => o.trim()).filter(Boolean);
    if (options.length < 2) return toast.err('أضف خيارين على الأقل');
    if (f.correct >= options.length || !f.options[f.correct].trim()) return toast.err('حدد الإجابة الصحيحة من الخيارات المكتوبة');
    const correct = f.options.slice(0, f.correct).filter((o) => o.trim()).length; // الفهرس بعد حذف الخيارات الفارغة
    const sb = supabase();
    const { data, error } = await sb.from('challenges').insert({ category: f.category, kind: f.kind, question: f.question.trim(), media_url: f.media_url || null, options, explanation: f.explanation || null,
      xp: parseInt(f.xp, 10) || 0, active_date: f.category === 'daily' ? f.active_date : null, ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null }).select('id').single();
    if (error) return toast.err(error.message);
    const { error: e2 } = await sb.from('challenge_answers').insert({ challenge_id: data.id, correct_index: correct });
    if (e2) { await sb.from('challenges').delete().eq('id', data.id); return toast.err(e2.message); }
    toast.ok('تم نشر التحدي'); setF(null); load();
  }
  async function toggle(c: any) { await supabase().from('challenges').update({ active: !c.active }).eq('id', c.id); load(); }
  async function del(c: any) { if (confirm('حذف التحدي ومحاولاته؟')) { await supabase().from('challenges').delete().eq('id', c.id); load(); } }
  async function openWinners(c: any) {
    const { data } = await supabase().from('challenge_attempts').select('user_id,correct,created_at,profiles(username)').eq('challenge_id', c.id).eq('correct', true).order('created_at').limit(200);
    setWinners({ ch: c, rows: data || [] });
  }
  async function award(uid: string) { try { await rpc('admin_award_contest', { p_challenge: winners!.ch.id, p_user: uid }); toast.ok(`تم منح ${settings?.xp.contest_win ?? ''} نقطة للفائز`); } catch (e: any) { toast.err(e.message); } }
  async function media(file?: File) { if (!file || !f) return; try { const up = await uploadTo('challenges', 'media', file); setF({ ...f, media_url: up.publicUrl }); } catch (e: any) { toast.err(e.message); } }

  return (
    <>
      <div className="row between"><h1><Localized text={"🧠 التحديات والمسابقات"} /></h1><button className="btn" onClick={() => setF({ ...blank, options: [...blank.options], active_date: today(), xp: String(settings?.xp.daily_challenge ?? 10) })}><Localized text={"+ تحدٍ جديد"} /></button></div>
      {!list ? <Skeletons /> : (
        <div className="table-wrap"><table><thead><tr><th><Localized text={"السؤال"} /></th><th><Localized text={"الفئة"} /></th><th><Localized text={"النقاط"} /></th><th><Localized text={"الموعد"} /></th><th><Localized text={"المحاولات"} /></th><th /></tr></thead>
          <tbody>{list.map((c) => (<tr key={c.id}><td style={{ whiteSpace: 'normal', minWidth: 220 }}><b>{c.question}</b><br /><span className="muted">{KINDS[c.kind]} <Localized text={"· الصحيحة:"} /> {c.options[c.challenge_answers?.correct_index ?? 0]}</span></td>
            <td>{c.category === 'daily' ? 'يومي' : 'خاص'}</td><td>{c.xp}</td><td>{c.active_date || (c.ends_at ? fmtDate(c.ends_at) : '—')}</td><td>{c.challenge_attempts?.[0]?.count ?? 0}</td>
            <td className="row" style={{ flexWrap: 'nowrap' }}><button className="btn sm" onClick={() => openWinners(c)}><Localized text={"الفائزون"} /></button><button className="btn sm ghost" onClick={() => toggle(c)}>{c.active ? <Localized text={"إيقاف"} /> : <Localized text={"تفعيل"} />}</button><button className="btn sm danger" onClick={() => del(c)}><Localized text={"حذف"} /></button></td></tr>))}</tbody></table></div>)}
      {f && (
        <Modal title="تحدٍ جديد" onClose={() => setF(null)}>
          <form className="stack" onSubmit={save}>
            <div className="row"><label className="f grow"><span><Localized text={"الفئة"} /></span><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, xp: String(settings?.xp[e.target.value === 'daily' ? 'daily_challenge' : 'special_challenge'] ?? f.xp) })}><option value="daily"><Localized text={"تحدي اليوم"} /></option><option value="special"><Localized text={"تحدٍ خاص / مسابقة"} /></option></select></label>
              <label className="f grow"><span><Localized text={"النوع"} /></span><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
            <label className="f"><span><Localized text={"السؤال"} /></span><textarea className="input" required rows={2} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></label>
            <label className="f"><span><Localized text={"صورة/صوت (اختياري)"} /></span><LocalizedInput className="input" dir="ltr" value={f.media_url} onChange={(e) => setF({ ...f, media_url: e.target.value })} placeholder="رابط mp3 أو صورة" /><input type="file" accept="image/*" onChange={(e) => media(e.target.files?.[0])} /></label>
            <div className="stack"><span className="muted"><Localized text={"الخيارات (اختر الصحيح):"} /></span>
              {f.options.map((o, i) => <div key={i} className="row"><input type="radio" name="correct" checked={f.correct === i} onChange={() => setF({ ...f, correct: i })} /><input className="input grow" value={o} placeholder={`الخيار ${i + 1}`} onChange={(e) => { const n = [...f.options]; n[i] = e.target.value; setF({ ...f, options: n }); }} /></div>)}
              {f.options.length < 6 && <button type="button" className="btn sm ghost" onClick={() => setF({ ...f, options: [...f.options, ''] })}><Localized text={"+ خيار"} /></button>}</div>
            <label className="f"><span><Localized text={"شرح الإجابة (يظهر بعد المحاولة)"} /></span><input className="input" value={f.explanation} onChange={(e) => setF({ ...f, explanation: e.target.value })} /></label>
            <div className="row"><label className="f grow"><span><Localized text={"النقاط"} /></span><input className="input" type="number" min={0} value={f.xp} onChange={(e) => setF({ ...f, xp: e.target.value })} /></label>
              {f.category === 'daily' ? <label className="f grow"><span><Localized text={"تاريخ النشر"} /></span><input className="input" type="date" value={f.active_date} onChange={(e) => setF({ ...f, active_date: e.target.value })} /></label>
                : <label className="f grow"><span><Localized text={"ينتهي في"} /></span><input className="input" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></label>}</div>
            <button className="btn"><Localized text={"نشر"} /></button>
          </form>
        </Modal>)}
      {winners && (
        <Modal title="المجيبون الصحيحون" onClose={() => setWinners(null)}>
          <p className="muted">اضغط «إعلان فائز» لمنح جائزة المسابقة ({settings?.xp.contest_win} نقطة). تُمنح مرة واحدة لكل مستخدم.</p>
          {winners.rows.length === 0 ? <p className="muted"><Localized text={"لا إجابات صحيحة بعد."} /></p> : winners.rows.map((r) => <div key={r.user_id} className="row between"><span>{r.profiles?.username}</span><button className="btn sm ok" onClick={() => award(r.user_id)}><Localized text={"إعلان فائز 🏆"} /></button></div>)}
        </Modal>)}
    </>
  );
}
