'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/util';
import { Empty, Skeletons } from '@/components/Ui';
import { PushButton } from '@/components/Push';
import { useMe } from '@/components/Me';

const ICON: Record<string, string> = { xp: '⭐', task: '📸', new_task: '🆕', purchase: '🛍️', level: '🚀', achievement: '🏅', top3: '🏆', new_challenge: '🧠', contest: '🎉', ig: '🔗', follow: '👥', chat_mention: '📣', chat_reply: '💬', chat_mute: '🔇' };

export default function Page() {
  const { me } = useMe();
  const [items, setItems] = useState<any[] | null>(null);
  const load = useCallback(async () => {
    if (!me) return;
    const sb = supabase();
    const { data } = await sb.from('notifications').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100);
    setItems(data || []);
    const { error } = await sb.from('notifications').update({ read: true }).eq('user_id', me.id).eq('read', false);
    if (!error) {
      setItems(old => old?.map(n => ({ ...n, read: true })) || []);
      window.dispatchEvent(new Event('notifications-read'));
    }
  }, [me]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!me) return;
    const sb = supabase();
    const channel = sb.channel('notification-view-' + me.id).on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + me.id }, () => { void load(); }).subscribe();
    return () => { void sb.removeChannel(channel); };
  }, [me, load]);
  async function readAll() {
    if (!me) return;
    await supabase().from('notifications').update({ read: true }).eq('user_id', me.id).eq('read', false);
    window.dispatchEvent(new Event('notifications-read'));
    load();
  }
  return (
    <>
      <div className="page-heading row between"><div><h1>الإشعارات</h1><p className="muted">تُقرأ الإشعارات تلقائياً عند فتح الصفحة.</p></div><button className="btn sm ghost" onClick={readAll}>تعليم الكل كمقروء</button></div>
      <PushButton />
      {!items ? <Skeletons /> : items.length === 0 ? <Empty icon="🔕" title="لا توجد إشعارات" /> : items.map((n) => (
        <Link key={n.id} href={n.link || '/'} className="list-row" style={{ opacity: n.read ? .65 : 1, borderColor: n.read ? undefined : 'var(--primary)' }}
          onClick={() => supabase().from('notifications').update({ read: true }).eq('id', n.id)}>
          <span style={{ fontSize: '1.4rem' }}>{ICON[n.kind] || '🔔'}</span>
          <div className="grow"><b>{n.title}</b>{n.body && <p className="muted">{n.body}</p>}</div><span className="muted">{fmtDate(n.created_at)}</span>
        </Link>))}
    </>
  );
}
