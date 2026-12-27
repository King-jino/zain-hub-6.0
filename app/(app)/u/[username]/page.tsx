'use client';
import { Localized } from '@/components/LanguageSwitch';
import { ProfileShowcase } from '@/components/ProfileShowcase';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { fmtNum, rpc } from '@/lib/util';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';

import { FollowList } from '@/components/FollowList';
import { Empty, Modal, Skeletons } from '@/components/Ui';
import { DirectChatButton } from '@/components/DirectChatControls';

export default function PublicProfile({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const { me, settings, refresh } = useMe();
  const toast = useToast();
  const [p, setP] = useState<any | null | undefined>(undefined);
  const [list, setList] = useState<'followers' | 'following' | null>(null);
  const [busy, setBusy] = useState(false);
  const [donating, setDonating] = useState(false);
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const donationId = useRef('');

  const load = useCallback(() => rpc('get_profile_showcase', { p_username: decodeURIComponent(username) }).then(setP).catch(() => setP(null)), [username]);
  useEffect(() => {
    load();
    rpc('record_profile_visit', { p_username: decodeURIComponent(username) }).catch(() => {});   // تسجيل زيارة (مرة يومياً لكل زائر)
  }, [load, username]);

  async function toggle() {
    setBusy(true);
    try { await rpc('toggle_follow', { p_user: p.id }); await load(); } catch (e: any) { toast.err(e.message); }
    setBusy(false);
  }
  function openDonation() {
    donationId.current = crypto.randomUUID();
    setAmount(''); setDonating(true);
  }
  async function donate() {
    const n = Number(amount);
    if (!me || !p || sending || !Number.isSafeInteger(n) || n < 1 || n > 1000000 || n > me.xp_balance) return;
    setSending(true);
    try {
      const sent = await rpc<boolean>('donate_points', { p_user: p.id, p_amount: n, p_request: donationId.current });
      toast.ok(sent ? 'تم إرسال التبرع بنجاح' : 'تمت معالجة هذا التبرع مسبقاً');
      setDonating(false); await refresh(); await load();
    } catch (e: any) { toast.err(e.message); }
    finally { setSending(false); }
  }
  if (p === undefined) return <Skeletons n={1} />;
  if (!p) return <Empty icon="🕵️" title="المستخدم غير موجود" />;
  return (
    <>
<ProfileShowcase playBioAudio={!p.is_me} person={p} curve={settings?.level_curve} stats={[
{icon:'⭐',label:'الرصيد',value:p.xp_balance ?? 0},
{icon:'👥',label:'المتابعون',value:p.followers,action:()=>setList('followers')},
{icon:'➕',label:'يتابع',value:p.following,action:()=>setList('following')},
{icon:'👁',label:'الزيارات',value:Number(p.visits_total)}
]}>{!p.is_me && <div className="row">
        <button className="btn" disabled={busy} onClick={toggle}>{p.is_following?'إلغاء المتابعة':'متابعة'}</button>
        <DirectChatButton userId={p.id} />
        <button className="btn ok" disabled={!me || !!me.banned || me.xp_balance < 1} onClick={openDonation}><Localized text={"🎁 تبرع بالنقاط"} /></button>
      </div>}</ProfileShowcase>
      {donating && me && <Modal title={`تبرع إلى ${p.display_name || p.username}`} onClose={() => { if (!sending) setDonating(false); }}>
        <p><Localized text={"رصيدك المتاح"} /> <b>{fmtNum(me.xp_balance)}</b> <Localized text={"نقطة"} /></p>
        <label className="f"><span><Localized text={"عدد النقاط"} /></span><input className="input" type="number" min={1} max={Math.min(me.xp_balance, 1000000)} step={1} value={amount} onChange={e => setAmount(e.target.value)} disabled={sending} /></label>
        <p className="muted"><Localized text={"ستُخصم النقاط من رصيدك وتُضاف إلى رصيد العضو. لا يتغير مستوى أي منكما."} /></p>
        <button className="btn ok" disabled={sending || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > Math.min(me.xp_balance, 1000000)} onClick={donate}>{sending ? 'جارٍ الإرسال…' : 'تأكيد التبرع'}</button>
      </Modal>}
      <details className="profile-fold"><summary><Localized text={"🏅 الأوسمة"} /></summary>
      {p.achievements.length === 0 ? <p className="muted"><Localized text={"لا أوسمة بعد."} /></p> : <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>{p.achievements.map((a: any) => <div key={a.code} className="card ach"><div className="ic">{a.icon}</div><b>{a.name}</b><p className="muted">{a.description}</p></div>)}</div>}
      </details>
      {list && <FollowList username={p.username} kind={list} meId={me?.id} onClose={() => setList(null)} onChange={load} />}
    </>
  );
}
