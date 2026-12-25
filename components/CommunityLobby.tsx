'use client';
import { CinemaLiveBadge } from './CinemaLiveBadge';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { rpc, fmtDay } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Avatar } from './Avatar';
import { Modal } from './Ui';
import { ChatNoteEditor } from './ChatNoteEditor';
import { ChatBubbleShop } from './ChatBubbleShop';
import { HubIcon } from './HubIcon';

export type CommunityRoom = { id: string; name: string; description: string | null; icon: string; owner_id: string | null; visibility: string; is_direct?: boolean };
type Person = { user_id: string; username: string; display_name: string | null; avatar_url: string | null; role: string };
const roles: Record<string,string> = { admin:'الإدارة', owner:'مالك الغرفة', moderator:'مشرف الغرفة', member:'عضو' };
export const roomRole = (role?: string) => roles[role || 'member'] || 'عضو';

export function CommunityLobby({ openRoom, premium, refreshPremium }: { openRoom: (r: CommunityRoom) => void; premium: boolean; refreshPremium: () => void }) {
  const { me, refresh } = useMe();
  const toast = useToast();
  const [rooms, setRooms] = useState<CommunityRoom[] | null>(null);
  const [archived,setArchived] = useState<CommunityRoom[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState<'note'|'room'|'premium'|'direct'|'bubbles'|null>(null);
  const [viewNote,setViewNote]=useState<any|null>(null);
  const [recipient,setRecipient] = useState('');
  const [blocked,setBlocked] = useState<{user_id:string;username:string}[]>([]);
  const [form, setForm] = useState({ name:'', description:'', icon:'💬', private:false });
  const [expiry, setExpiry] = useState<string|null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const sb = supabase();
    const [r,n,a] = await Promise.all([
      sb.from('chat_rooms').select('id,name,description,icon,owner_id,visibility,is_direct').eq('active',true).order('sort').order('created_at'),
      sb.from('chat_notes').select('user_id,body,color,audio_url,expires_at,profiles(username,display_name,avatar_url)').gt('expires_at',new Date().toISOString()).order('expires_at',{ascending:false}),
      me ? sb.from('chat_rooms').select('id,name,description,icon,owner_id,visibility,is_direct').eq('active',false).eq('owner_id',me.id).eq('is_direct',false) : Promise.resolve({data:[]})
    ]);
    if (r.error) toast.err(r.error.message);
    const list=(r.data || []) as CommunityRoom[];
    await Promise.all(list.filter(x => x.is_direct).map(async x => { try { const peer=await rpc<string>('direct_chat_peer',{p_room:x.id}); if(peer) x.name='@'+peer; } catch {} }));
    setRooms(list); setNotes(n.data || []); setArchived((a.data || []) as CommunityRoom[]);
  }, [toast,me?.id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if(panel==='direct') void rpc<{user_id:string;username:string}[]>('my_chat_blocks').then(setBlocked).catch(() => {}); },[panel]);
  async function run(fn: () => Promise<void>) {
    if (busy) return; setBusy(true);
    try { await fn(); setPanel(null); await load(); } catch (e: any) { toast.err(e.message); } finally { setBusy(false); }
  }
  async function showPremium() {
    try { setExpiry(await rpc<string|null>('my_chat_premium')); setPanel('premium'); } catch (e: any) { toast.err(e.message); }
  }
  return <div className="cc-lobby">
    <div className="row between cc-lobby-title"><h1>المحادثات</h1><small className="muted">نوت الأعضاء</small></div>
    <section className="cc-notes">
      <button className="cc-note-tile" onClick={() => setPanel('note')}>
        <span className="cc-note-avatar"><Avatar name={me?.display_name || me?.username} url={me?.avatar_url} size={48} /><i>＋</i></span>
        {notes.find(n => n.user_id===me?.id) && <span className={'cc-note-bubble note-color-'+(notes.find(n => n.user_id===me?.id)?.color || 'blue')}>{notes.find(n => n.user_id===me?.id)?.body || '🎙'}</span>}
        <small>نوتك</small></button>
      {notes.filter(n => n.user_id!==me?.id).map(n => <button key={n.user_id} className="cc-note-tile" onClick={() => setViewNote(n)}>
        <span className="cc-note-avatar"><Avatar name={n.profiles?.display_name || n.profiles?.username} url={n.profiles?.avatar_url} size={48} /></span>
        <span className={'cc-note-bubble note-color-'+(n.color || 'blue')}>{n.audio_url?'🎙 ':''}{n.body || 'نوت صوتية'}</span><small>{n.profiles?.display_name || n.profiles?.username}</small></button>)}
    </section>
    <div className="cc-lobby-actions"><button className="btn" onClick={() => setPanel('room')}><HubIcon name="chat" /> إنشاء غرفة</button>
      <CinemaLiveBadge lobby />
      <button className="btn ghost" onClick={() => setPanel('direct')}><HubIcon name="user" /> خاص</button>
      <button className="btn ghost" onClick={() => setPanel('bubbles')}><HubIcon name="spark" /> الفقاعات</button>
      <button className="btn ghost cc-premium-btn" onClick={showPremium}><HubIcon name="spark" /> المميزة</button></div>
    <div className="row between"><h2>غرف الدردشة</h2><small className="muted">{rooms?.length ?? '…'} غرفة</small></div>
    <input className="input cc-room-search" type="search" aria-label="البحث في الغرف" placeholder="ابحث عن محادثة أو غرفة" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="cc-room-grid">{rooms?.filter(r => r.id!=='00000000-0000-4000-8000-000000000065' && (r.name+' '+(r.description || '')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(r => <button key={r.id} className="cc-room-card" onClick={() => openRoom(r)}>
      <span className="cc-room-icon">{r.icon}</span><span className="grow"><b>{r.name}</b><small>{r.description || 'غرفة للدردشة'}</small></span>
      <span className="cc-room-type">{r.visibility==='private' ? '🔒 خاصة' : '🌐 عامة'}</span><span aria-hidden>‹</span>
    </button>)}</div>
    {rooms?.length===0 && <p className="muted">لا توجد غرف متاحة حالياً.</p>}
    {archived.length>0 && <section className="stack"><h2>غرفك المخفية</h2>{archived.map(r => <div key={r.id} className="cc-room-card">
      <b className="grow">{r.icon} {r.name}</b><button className="btn sm ghost" disabled={busy} onClick={() => run(async () => {
        await rpc('update_community_room',{p_room:r.id,p_name:r.name,p_description:r.description,p_icon:r.icon,p_active:true}); toast.ok('تم إظهار الغرفة');
      })}>إظهار</button></div>)}</section>}
    {panel==='note' && me && <ChatNoteEditor userId={me.id} initial={notes.find(n => n.user_id===me.id)} onSaved={() => { void load(); }} onClose={() => setPanel(null)} />}
    {viewNote && <Modal title={viewNote.profiles?.display_name || viewNote.profiles?.username || 'نوت'} onClose={() => setViewNote(null)}>
      <p className={'note-view note-color-'+(viewNote.color || 'blue')}>{viewNote.body || 'نوت صوتية'}</p>
      {viewNote.audio_url && <audio controls src={viewNote.audio_url} />}
      <Link className="btn ghost" href={'/u/'+encodeURIComponent(viewNote.profiles?.username || '')}>عرض الملف</Link>
    </Modal>}
    {panel==='bubbles' && <Modal title="فقاعات الدردشة" onClose={() => setPanel(null)}><ChatBubbleShop /></Modal>}
    {panel==='room' && <Modal title="إنشاء غرفة دردشة" onClose={() => setPanel(null)}>
      <p className="muted">متاح من المستوى 5. يمكنك امتلاك ثلاث غرف نشطة.</p>
      <input className="input" placeholder="اسم الغرفة" maxLength={40} value={form.name} onChange={e => setForm({...form,name:e.target.value})} />
      <input className="input" placeholder="وصف الغرفة" maxLength={160} value={form.description} onChange={e => setForm({...form,description:e.target.value})} />
      <input className="input" placeholder="أيقونة" maxLength={8} value={form.icon} onChange={e => setForm({...form,icon:e.target.value})} />
      <label className="row"><input type="checkbox" checked={form.private} onChange={e => setForm({...form,private:e.target.checked})} /> غرفة خاصة بالدعوة</label>
      <button className="btn" disabled={busy || form.name.trim().length<2} onClick={() => run(async () => {
        const id=await rpc<string>('create_community_room',{p_name:form.name,p_description:form.description,p_icon:form.icon,p_private:form.private});
        const r={id,name:form.name,description:form.description,icon:form.icon,owner_id:me!.id,visibility:form.private?'private':'public'};
        setForm({name:'',description:'',icon:'💬',private:false}); openRoom(r);
      })}>إنشاء</button>
    </Modal>}
    {panel==='premium' && <Modal title="👑 عضوية الدردشة المميزة" onClose={() => setPanel(null)}>
      <p>400 نقطة لكل 30 يوماً. جوائز مضاعفة، خصم 15% في المتجر، محاولة روليت مجانية إضافية يومياً وحظ ذهبي، مع مزايا الدردشة.</p>
      {expiry && <p className="muted">نهاية الاشتراك المسجلة {fmtDay(expiry)}</p>}
      <p className="muted">الرصيد الحالي {me?.xp_balance ?? 0} نقطة. التجديد يدوي.</p>
      <button className="btn" disabled={busy || (me?.xp_balance || 0)<400} onClick={() => run(async () => {
        await rpc('subscribe_chat_premium'); refreshPremium(); await refresh(); toast.ok('تم تفعيل العضوية لمدة 30 يوماً');
      })}>اشتراك أو تمديد · 400 ⭐</button>
    </Modal>}
    {panel==='direct' && <Modal title="محادثة خاصة" onClose={() => setPanel(null)}>
      <input className="input" placeholder="اسم المستخدم" value={recipient} onChange={e => setRecipient(e.target.value)} />
      <button className="btn" disabled={busy || !recipient.trim()} onClick={() => run(async () => {
        const {data,error}=await supabase().from('profiles').select('id,username').eq('username',recipient.trim().replace(/^@/,'')).maybeSingle();
        if(error || !data) throw new Error('لم نجد العضو');
        const id=await rpc<string>('open_direct_chat',{p_user:data.id});
        openRoom({id,name:'@'+data.username,description:'محادثة خاصة',icon:'✉️',owner_id:null,visibility:'private',is_direct:true}); setRecipient('');
      })}>فتح المحادثة</button>
      <button className="btn danger" disabled={busy || !recipient.trim()} onClick={() => run(async () => {
        const {data,error}=await supabase().from('profiles').select('id').eq('username',recipient.trim().replace(/^@/,'')).maybeSingle();
        if(error || !data) throw new Error('لم نجد العضو');
        await rpc('set_chat_block',{p_user:data.id,p_block:true}); setRecipient(''); toast.ok('تم حظر المحادثة الخاصة');
      })}>حظر المحادثة الخاصة</button>
      {blocked.map(p => <div key={p.user_id} className="row between"><span>@{p.username}</span>
        <button className="btn sm ghost" disabled={busy} onClick={() => run(async () => {
          await rpc('set_chat_block',{p_user:p.user_id,p_block:false}); toast.ok('تم رفع الحظر');
        })}>رفع الحظر</button></div>)}
    </Modal>}
  </div>;
}

export function RoomMembers({ room, onClose, onChanged }: { room: CommunityRoom; onClose: () => void; onChanged: () => void }) {
  const { me } = useMe(); const toast=useToast();
  const [online,setOnline]=useState<Person[]>([]), [joined,setJoined]=useState<Person[]>([]);
  const [manage,setManage]=useState(false), [username,setUsername]=useState(''), [busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(false), [form,setForm]=useState({name:room.name,description:room.description || '',icon:room.icon});
  const [tab,setTab]=useState<'online'|'joined'>('online');
  const load=useCallback(async () => {
    try {
      const [a,b,c]=await Promise.all([rpc<Person[]>('room_online_list',{p_room:room.id}),rpc<Person[]>('room_registered_list',{p_room:room.id}),rpc<boolean>('room_manage',{p_room:room.id})]);
      setOnline(a || []); setJoined(b || []); setManage(c);
    } catch (e: any) { toast.err(e.message); }
  }, [room.id,toast]);
  useEffect(() => { void load(); }, [load]);
  async function action(id: string, kind: string) {
    if (kind==='kick' && !window.confirm('إزالة العضو ومنعه من الغرفة لمدة ساعة؟')) return;
    setBusy(true);
    try { await rpc('room_member_action',{p_room:room.id,p_user:id,p_action:kind,p_minutes:60});
      if(kind==='leave') { onClose(); window.location.assign('/chat'); return; }
      await load(); onChanged(); toast.ok('تم تنفيذ الإجراء'); }
    catch(e: any) { toast.err(e.message); } finally { setBusy(false); }
  }
  async function invite() {
    const {data,error}=await supabase().from('profiles').select('id').eq('username',username.trim().replace(/^@/,'')).maybeSingle();
    if (error || !data) return toast.err('لم نجد العضو');
    await action(data.id,'invite'); setUsername('');
  }
  const canAssign=me?.role==='admin' || me?.id===room.owner_id;
  return <Modal title="أعضاء الغرفة" onClose={onClose}>
    <div className="cc-tabs"><button className={tab==='online'?'selected':''} onClick={() => setTab('online')}>متصلون الآن ({online.length})</button>
      <button className={tab==='joined'?'selected':''} onClick={() => setTab('joined')}>المنضمون ({joined.length})</button></div>
    {(tab==='online'?online:joined).map(p => <div className="cc-member-row" key={p.user_id}>
      <Avatar name={p.display_name || p.username} url={p.avatar_url} size={34} />
      <Link className="grow" href={'/u/'+encodeURIComponent(p.username)}><b>{p.display_name || p.username}</b><small>{roomRole(p.role)}</small></Link>
      {manage && p.user_id!==me?.id && p.role!=='admin' && p.role!=='owner' && <div className="cc-member-actions">
        <button className="btn sm danger" disabled={busy} onClick={() => action(p.user_id,'kick')}>طرد</button>
        {canAssign && <button className="btn sm ghost" disabled={busy} onClick={() => action(p.user_id,p.role==='moderator'?'member':'moderator')}>{p.role==='moderator'?'إلغاء الإشراف':'ترقية'}</button>}
      </div>}
    </div>)}
    {(tab==='online'?online:joined).length===0 && <p className="muted">لا يوجد أعضاء في هذه القائمة.</p>}
    {manage && <div className="stack"><input className="input" value={username} onChange={e => setUsername(e.target.value)} placeholder="اسم المستخدم لدعوة عضو" />
      <button className="btn" disabled={busy || !username.trim()} onClick={invite}>دعوة</button></div>}
    {canAssign && !room.is_direct && <button className="btn ghost" onClick={() => setEditing(v => !v)}>إعدادات الغرفة</button>}
    {editing && <div className="stack">
      <input className="input" value={form.name} maxLength={40} onChange={e => setForm({...form,name:e.target.value})} />
      <input className="input" value={form.description} maxLength={160} onChange={e => setForm({...form,description:e.target.value})} />
      <input className="input" value={form.icon} maxLength={8} onChange={e => setForm({...form,icon:e.target.value})} />
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); try { await rpc('update_community_room',{p_room:room.id,p_name:form.name,p_description:form.description,p_icon:form.icon,p_active:true}); toast.ok('تم الحفظ'); onChanged(); }
        catch(e: any) { toast.err(e.message); } finally { setBusy(false); }
      }}>حفظ</button>
      <button className="btn danger" disabled={busy} onClick={async () => {
        if(!window.confirm('إخفاء الغرفة عن الأعضاء؟')) return;
        try { await rpc('update_community_room',{p_room:room.id,p_name:form.name,p_description:form.description,p_icon:form.icon,p_active:false}); onChanged(); }
        catch(e: any) { toast.err(e.message); }
      }}>إخفاء الغرفة</button>
    </div>}
    {!room.is_direct && room.owner_id!==me?.id && me && <button className="btn ghost" disabled={busy} onClick={() => action(me.id,'leave')}>مغادرة قائمة الأعضاء</button>}
  </Modal>;
}
