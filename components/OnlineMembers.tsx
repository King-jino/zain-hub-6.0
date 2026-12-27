'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import { Avatar } from './Avatar';

type Member = { id: string; username: string; display_name: string | null; avatar_url: string | null; equipped_frame: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const activityNames: Record<string,string> = { '/':'الرئيسية', '/academy':'الأكاديمية', '/chat':'الدردشة', '/profile':'الملف الشخصي',
  '/store':'المتجر', '/leaderboard':'المتصدرون', '/dubbing':'الدبلجة', '/tasks':'المهام', '/challenge':'تحدي اليوم', '/wheel':'عجلة الحظ' };
const publicActivity = (path: string) => activityNames[path] || 'يتصفح الموقع';

export function OnlineMembers() {
  const { me } = useMe();
  const userId = me?.id;
  const path = usePathname();
  const [share,setShare] = useState<boolean|null>(null);
  const [activities,setActivities] = useState<Record<string,string>>({});
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'connecting' | 'online' | 'error'>('connecting');
  const [ids, setIds] = useState<string[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [retry, setRetry] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { try { setShare(localStorage.getItem('share-community-activity')!=='off'); } catch { setShare(false); } }, []);
  useEffect(() => {
    if (!userId || share===null) return;
    let disposed = false;
    const sb = supabase();
    let channel: ReturnType<typeof sb.channel> | null = null;
    setStatus('connecting'); setIds([]); setMembers([]);
    async function connect() {
      const { data: { session }, error } = await sb.auth.getSession();
      if (disposed) return;
      if (error || !session) { setStatus('error'); return; }
      await sb.realtime.setAuth(session.access_token);
      if (disposed) return;
      const ch = sb.channel('online-members', { config: { private: true, presence: { key: userId!, enabled: true } } });
      channel = ch;
      ch.on('presence', { event: 'sync' }, () => {
        if (disposed) return;
        const state=ch.presenceState() as Record<string,Array<{activity?: string}>>;
        const next = Object.keys(state).filter(id => UUID.test(id)).sort();
        const allowed=new Set(Object.values(activityNames).concat(['يتصفح الموقع','متصل']));
        setActivities(Object.fromEntries(next.map(id => [id,state[id]?.map(x => x.activity).find(x => x && allowed.has(x)) || 'متصل'])));
        setIds(prev => prev.join(',') === next.join(',') ? prev : next);
      }).subscribe(async (state: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED') => {
        if (disposed) return;
        if (state === 'SUBSCRIBED') {
          const result = await ch.track({ user_id: userId, activity:share?publicActivity(path):'متصل' });
          if (!disposed) setStatus(result === 'ok' ? 'online' : 'error');
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
          setStatus('error'); setIds([]); setMembers([]);
        }
      });
    }
    void connect().catch(() => { if (!disposed) setStatus('error'); });
    return () => { disposed = true; if (channel) void sb.removeChannel(channel); };
  }, [userId, retry, path, share]);

  useEffect(() => {
    let cancelled = false;
    if (!ids.length) { setMembers([]); return; }
    const timer = setTimeout(async () => {
      const sb = supabase();
      const chunks: string[][] = [];
      for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
      try {
        const results = await Promise.all(chunks.map(chunk => sb.from('profiles')
          .select('id,username,display_name,avatar_url,equipped_frame').in('id', chunk).eq('banned', false)));
        if (cancelled) return;
        if (results.some(r => r.error)) { setStatus('error'); return; }
        const rows = results.flatMap(r => (r.data || []) as Member[]);
        setMembers(rows.sort((a,b) => a.id === userId ? -1 : b.id === userId ? 1 : a.username.localeCompare(b.username)));
      } catch { if (!cancelled) setStatus('error'); }
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [ids, userId]);

  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) { if (!box.current?.contains(e.target as Node)) setOpen(false); }
    function escape(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  if (!userId) return null;
  return <div className="online-header-entry" ref={box}>
    {open && <section className="online-panel" aria-label="الأعضاء المتصلون الآن">
      <div className="row between"><h2><Localized text={"الأعضاء المتصلون"} /></h2><LocalizedButton className="iconbtn" onClick={() => setOpen(false)} aria-label="إغلاق">✕</LocalizedButton></div>
      {status === 'connecting' ? <p className="muted"><Localized text={"جارٍ الاتصال…"} /></p> : status === 'error' ?
        <div className="stack"><p className="muted"><Localized text={"تعذر الاتصال بقائمة الأعضاء."} /></p><button className="btn sm ghost" onClick={() => setRetry(r => r + 1)}><Localized text={"إعادة المحاولة"} /></button></div> :
        members.length === 0 ? <p className="muted"><Localized text={"لا يوجد أعضاء متصلون حالياً."} /></p> :
          <div className="online-list">{members.map(m => <Link key={m.id} href={m.id === userId ? '/profile' : `/u/${encodeURIComponent(m.username)}`} className="online-member" onClick={() => setOpen(false)}>
            <span className="online-avatar"><Avatar name={m.display_name || m.username} url={m.avatar_url} frame={m.equipped_frame} size={38} /><i /></span>
            <span className="grow"><b>{m.display_name || m.username}</b><br /><small className="muted">{activities[m.id] || 'متصل'}</small></span>
            {m.id === userId && <span className="badge"><Localized text={"أنت"} /></span>}
          </Link>)}</div>}
      <label className="row muted"><input type="checkbox" checked={share===true} onChange={e => {
        setShare(e.target.checked); try { localStorage.setItem('share-community-activity',e.target.checked?'on':'off'); } catch {}
      }} /> <Localized text={"مشاركة القسم الذي أتصفحه"} /></label>
    </section>}
    <button className="online-header-button" aria-label={status==='online'?'الأعضاء المتصلون الآن '+ids.length:'عرض الأعضاء المتصلين'} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>
      <span className={status==='online'?'online-indicator':'online-indicator offline'} aria-hidden="true"/>
      <b dir="ltr">{status==='online'?ids.length:'–'}</b>
    </button>
  </div>;
}
