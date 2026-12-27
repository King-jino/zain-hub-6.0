'use client';
import { Localized } from '@/components/LanguageSwitch';
import { LvBadge } from '@/components/LvBadge';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';
import { Avatar } from './Avatar';
import { Modal } from './Ui';

type Row = { user_id: string; username: string; display_name: string | null; avatar_url: string | null; level: number; equipped_title: string | null; equipped_frame: string | null; i_follow: boolean; follows_me: boolean };

export function FollowList({ username, kind, meId, onClose, onChange }: { username: string; kind: 'followers' | 'following'; meId?: string; onClose: () => void; onChange?: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { rpc<Row[]>('get_follow_list', { p_username: username, p_kind: kind, p_limit: 200 }).then(setRows).catch((e) => { toast.err(e.message); setRows([]); }); }, [username, kind, toast]);

  async function toggle(r: Row) {
    try {
      const res = await rpc<{ following: boolean }>('toggle_follow', { p_user: r.user_id });
      setRows((s) => (s || []).map((x) => (x.user_id === r.user_id ? { ...x, i_follow: res.following } : x)));
      onChange?.();
    } catch (e: any) { toast.err(e.message); }
  }
  return (
    <Modal title={kind === 'followers' ? 'المتابعون' : 'يتابع'} onClose={onClose}>
      {!rows ? <p className="muted"><Localized text={"جارٍ التحميل…"} /></p> : rows.length === 0 ? <p className="muted"><Localized text={"لا أحد هنا بعد."} /></p> : rows.map((r) => (
        <div key={r.user_id} className="list-row">
          <Link href={`/u/${r.username}`} onClick={onClose} className="row grow"><Avatar name={r.display_name || r.username} url={r.avatar_url} frame={r.equipped_frame} size={38} />
            <span><b>{r.display_name || r.username}</b>{r.follows_me && <span className="badge" style={{ marginInlineStart: 6 }}><Localized text={"يتابعك"} /></span>}<br /><span className="muted"><LvBadge level={r.level} />{r.equipped_title ? ` · ${r.equipped_title}` : ''}</span></span></Link>
          {r.user_id !== meId && <button className={`btn sm ${r.i_follow ? 'ghost' : ''}`} onClick={() => toggle(r)}>{r.i_follow ? 'إلغاء المتابعة' : r.follows_me ? 'متابعة بالمقابل' : 'متابعة'}</button>}
        </div>))}
    </Modal>
  );
}
