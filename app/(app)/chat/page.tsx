'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chatDay, sameChatGroup } from '@/lib/chat-groups';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { cleanError, rpc } from '@/lib/util';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Avatar } from '@/components/Avatar';
import { Modal } from '@/components/Ui';
import { ChatSettings, useChatPrefs } from '@/components/ChatSettings';
import { ChatActivity } from '@/components/ChatActivity';
import { EMOJIS, isAudio } from '@/components/ChatExtras';
import { CommunityComposer, StickerArt, type Sticker } from '@/components/CommunityComposer';
import { CommunityLobby, RoomMembers, roomRole, type CommunityRoom } from '@/components/CommunityLobby';
import { MessageGesture, MentionAvatar, MessagePopup } from '@/components/ChatGestures';
import { bubbleStyle } from '@/lib/chat-bubbles';
import { VoiceMessage } from '@/components/VoiceMessage';
import { HubIcon } from '@/components/HubIcon';
import { playHubSound } from '@/lib/ui-sound';
import { ChatImage } from '@/components/ChatImage';
import { ChatAvatar } from '@/components/ChatAvatar';

type Message = { id: number; user_id: string; room_id: string; body: string; image_url: string | null; reply_to: number | null; deleted: boolean; created_at: string; pinned_at?: string | null; sticker_id?: string | null; edited_at?: string | null; image_views?:number };
type Marker = { message_id:number; user_id:string; name:string; avatar_url:string|null };
type Style = { id: string; username: string; display_name: string | null; avatar_url: string | null; equipped_title: string | null; equipped_frame: string | null; cosmetic_frame?:string|null; level: number; role: string; premium: boolean };
type Reaction = { message_id: number; user_id: string; emoji: string };
const PAGE=50;
const time=(d: string) => new Intl.DateTimeFormat('ar-DZ-u-nu-latn',{hour:'2-digit',minute:'2-digit'}).format(new Date(d));
function TextBody({ text }: { text: string }) {
  return <>{text.split(/(@الكل|@[a-zA-Z0-9_]{1,30})/g).map((part,i) => part==='@الكل'||part==='@all' ?
    <b key={i} className="cc-mention">{part}</b> : part.startsWith('@') ?
    <Link key={i} className="cc-mention" href={'/u/'+part.slice(1)}>{part}</Link> : part)}</>;
}
export default function ChatPage() {
  const { me }=useMe(); const toast=useToast();
  const [room,setRoom]=useState<CommunityRoom|null>(null);
  const [messages,setMessages]=useState<Message[]>([]);
  const [styles,setStyles]=useState<Record<string,Style>>({});
  const [stickers,setStickers]=useState<Record<string,Sticker>>({});
  const [reactions,setReactions]=useState<Reaction[]>([]);
  const [markers,setMarkers]=useState<Marker[]>([]);
  const lastRead=useRef(0);
  const [text,setText]=useState(''), [reply,setReply]=useState<Message|null>(null);
  const [menu,setMenu]=useState<Message|null>(null), [edit,setEdit]=useState<string|null>(null);
  const [menuRect,setMenuRect]=useState<DOMRect|null>(null);
  const [forward,setForward]=useState<Message|null>(null), [destinations,setDestinations]=useState<CommunityRoom[]>([]);
  const [hidden,setHidden]=useState<Set<number>>(new Set());
  const [mentionRequest,setMentionRequest]=useState<{name:string;id:number}|null>(null);
  const [bubbleCodes,setBubbleCodes]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false), [more,setMore]=useState(false), [loading,setLoading]=useState(false);
  const [panel,setPanel]=useState<'members'|'settings'|'saved'|null>(null);
  const [premium,setPremium]=useState(false);
  const [saved,setSaved]=useState<Message[]>([]);
  const [quotes,setQuotes]=useState<Record<number,Message>>({});
  const [canManage,setCanManage]=useState(false);
  const [typing,setTyping]=useState<string[]>([]);
  const lastTyping=useRef(0);
  const [online,setOnline]=useState(0);
  const [atBottom,setAtBottom]=useState(true);
  const box=useRef<HTMLDivElement>(null), stick=useRef(true);
  const {prefs,setPrefs,background}=useChatPrefs();
  const roomId=room?.id;
  useEffect(()=>{
    window.NativeHub?.setChatFocus?.(!!roomId);
    return ()=>window.NativeHub?.setChatFocus?.(false);
  },[roomId]);
  useEffect(()=>{
    lastRead.current=0; setMarkers([]);
    if(!roomId) return;
    let live=true;
    const load=()=>void rpc<Marker[]>('chat_read_markers',{p_room:roomId}).then(v=>{if(live)setMarkers(v);}).catch(()=>{});
    load();const t=setInterval(load,10000);return ()=>{live=false;clearInterval(t);};
  },[roomId]);
  useEffect(()=>{
    const root=box.current;
    if(!root || !roomId || !messages.length) return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const observer=new IntersectionObserver(entries=>{
      if(document.visibilityState!=='visible') return;
      const id=Math.max(0,...entries.filter(e=>e.isIntersecting && e.intersectionRatio>=.55)
        .map(e=>Number((e.target as HTMLElement).dataset.messageId)||0));
      if(id<=lastRead.current)return;
      if(timer)clearTimeout(timer);
      timer=setTimeout(()=>{if(document.visibilityState==='visible' && id>lastRead.current) {
        lastRead.current=id;void rpc('mark_chat_read',{p_room:roomId,p_message:id}).catch(()=>{lastRead.current=0;});
      }},500);
    },{root,threshold:[.55]});
    root.querySelectorAll('[data-message-id]').forEach(el=>observer.observe(el));
    return ()=>{observer.disconnect();if(timer)clearTimeout(timer);};
  },[roomId,messages,hidden]);
  function openMenu(m:Message,rect?:DOMRect) {
    setEdit(null); setMenuRect(rect || new DOMRect(window.innerWidth/2,window.innerHeight/2,0,0)); setMenu(m);
  }
  function changeText(value: string) {
    setText(value);
    if(roomId && value.trim() && Date.now()-lastTyping.current>2500) {
      lastTyping.current=Date.now(); void rpc('room_typing',{p_room:roomId}).catch(() => {});
    }
  }
  useEffect(() => {
    if(!roomId) return;
    let live=true;
    const load=() => { void rpc<string[]>('room_typing_names',{p_room:roomId}).then(v => { if(live) setTyping(v || []); }).catch(() => {}); };
    load(); const timer=setInterval(load,4000); return () => { live=false; clearInterval(timer); setTyping([]); };
  },[roomId]);
  useEffect(() => {
    if(!me?.id) return;
    void supabase().from('chat_hidden_messages').select('message_id').eq('user_id',me.id).then(({data}: {data: unknown}) => {
      setHidden(new Set(((data || []) as {message_id:number}[]).map(x => x.message_id)));
    });
  },[me?.id]);
  async function startForward(m:Message) {
    setMenu(null); setForward(m);
    const {data,error}=await supabase().from('chat_rooms').select('id,name,description,icon,owner_id,visibility,is_direct').eq('active',true);
    if(error) { toast.err(error.message); setForward(null); return; }
    setDestinations(((data || []) as CommunityRoom[]).filter(r => r.id!==roomId));
  }
  useEffect(() => {
    if(!roomId) return;
    void rpc<boolean>('room_manage',{p_room:roomId}).then(setCanManage).catch(() => setCanManage(false));
  },[roomId]);
  useEffect(() => {
    const vv=window.visualViewport;
    if(!roomId || !vv) return;
    const fit=() => { document.documentElement.style.setProperty('--vvh',vv.height+'px');document.documentElement.style.setProperty('--vvtop',vv.offsetTop+'px'); };
    fit(); vv.addEventListener('resize',fit);vv.addEventListener('scroll',fit);
    return () => { vv.removeEventListener('resize',fit);vv.removeEventListener('scroll',fit); document.documentElement.style.removeProperty('--vvh');document.documentElement.style.removeProperty('--vvtop'); };
  },[roomId]);
  const refreshPremium=useCallback(() => { void rpc<boolean>('chat_premium_status').then(setPremium).catch(() => {}); },[]);
  useEffect(() => { if(me) refreshPremium(); },[me?.id,refreshPremium]);
  const enter=useCallback((r: CommunityRoom, push=true) => {
    setRoom(r); setText(''); setReply(null); setMenu(null); setPanel(null); stick.current=true;setAtBottom(true);
    if(push) window.history.pushState({communityRoom:r.id},'', '/chat?room='+encodeURIComponent(r.id));
    if(!r.is_direct) void rpc('room_member_action',{p_room:r.id,p_user:me?.id,p_action:'join',p_minutes:60}).catch(() => {});
  },[me?.id]);
  useEffect(() => {
    let live=true;
    async function sync() {
      const id=new URLSearchParams(window.location.search).get('room');
      if(!id) { setRoom(null); setPanel(null); return; }
      if(!/^[0-9a-f-]{36}$/i.test(id)) { setRoom(null); return; }
      const {data}=await supabase().from('chat_rooms').select('id,name,description,icon,owner_id,visibility,is_direct').eq('id',id).eq('active',true).maybeSingle();
      if(live && data) {
        const r=data as CommunityRoom;
        if(r.is_direct) { try { const peer=await rpc<string>('direct_chat_peer',{p_room:r.id}); if(peer) r.name='@'+peer; } catch {} }
        if(live) enter(r,false);
      }
      else if(live) { setRoom(null); toast.err('الغرفة غير متاحة'); window.history.replaceState(null,'','/chat'); }
    }
    void sync(); window.addEventListener('popstate',sync);
    return () => { live=false; window.removeEventListener('popstate',sync); };
  },[enter,toast]);
  const merge=useCallback((rows: Message[]) => setMessages(old => {
    const map=new Map(old.map(m => [m.id,m])); rows.forEach(m => map.set(m.id,m));
    return [...map.values()].sort((a,b) => a.id-b.id);
  }),[]);
  useEffect(() => {
    if(!roomId) return;
    let live=true; const sb=supabase();
    setMessages([]); setStyles({}); setStickers({}); setReactions([]); setLoading(true); stick.current=true;
    async function fetchRecent(initial=false) {
      const {data,error}=await sb.from('chat_messages').select('*').eq('room_id',roomId!).order('id',{ascending:false}).limit(initial?PAGE:40);
      if(!live) return;
      if(error) { toast.err(cleanError(error.message)); setLoading(false); return; }
      if(initial) { setMessages(((data || []) as Message[]).reverse()); setMore((data || []).length===PAGE); setLoading(false); }
      else merge((data || []) as Message[]);
    }
    void fetchRecent(true);
    const ch=sb.channel('community-chat-'+roomId).on('postgres_changes',{event:'*',schema:'public',table:'chat_messages',filter:'room_id=eq.'+roomId},
      (p: any) => { if(live && p.new?.id) {
        merge([p.new as Message]);
        if(p.eventType==='INSERT' && p.new.user_id!==me?.id) playHubSound('message');
      } }).subscribe();
    const timer=setInterval(() => { if(document.visibilityState==='visible') void fetchRecent(); },10000);
    const ping=() => { void rpc('room_presence_ping',{p_room:roomId,p_active:document.visibilityState==='visible'}).catch(() => {}); };
    ping(); const heart=setInterval(ping,30000); document.addEventListener('visibilitychange',ping);
    const count=() => { void rpc<any[]>('room_online_list',{p_room:roomId}).then(a => { if(live) setOnline(a.length); }).catch(() => {}); };
    count(); const counts=setInterval(count,15000);
    return () => { live=false; clearInterval(timer); clearInterval(heart); clearInterval(counts); document.removeEventListener('visibilitychange',ping);
      void rpc('room_presence_ping',{p_room:roomId,p_active:false}).catch(() => {}); void sb.removeChannel(ch); };
  },[roomId,merge,toast,me?.id]);
  const userKey=useMemo(() => [...new Set([...messages,...saved,...Object.values(quotes)].map(m => m.user_id))].sort().join(','),[messages,saved,quotes]);
  const quoteKey=useMemo(() => [...new Set([...messages,...saved].map(m => m.reply_to).filter((id): id is number => id!==null))].sort((a,b) => a-b).join(','),[messages,saved]);
  useEffect(() => {
    if(!roomId || !quoteKey) { setQuotes({}); return; }
    let live=true;
    void supabase().from('chat_messages').select('*').eq('room_id',roomId).in('id',quoteKey.split(',').slice(-150)).then(({data}: {data: unknown}) => {
      if(live) setQuotes(Object.fromEntries(((data || []) as Message[]).map(m => [m.id,m])));
    });
    return () => { live=false; };
  },[roomId,quoteKey]);
  const stickerKey=useMemo(() => [...new Set([...messages,...saved].map(m => m.sticker_id).filter(Boolean))].sort().join(','),[messages,saved]);
  const messageKey=useMemo(() => messages.map(m => m.id).slice(-150).join(','),[messages]);
  useEffect(() => {
    if(!roomId || !userKey) return; let live=true;
    const args={p_room:roomId,p_users:userKey.split(',').slice(-200)};
    void Promise.all([rpc<Style[]>('chat_member_styles',args),rpc<Record<string,string>>('chat_member_frames',args).catch(()=>({} as Record<string,string>))]).then(([rows,frames]) => {
      if(live) setStyles(Object.fromEntries(rows.map(s => [s.id,{...s,cosmetic_frame:frames[s.id] || null}])));
    }).catch(() => {});
    return () => { live=false; };
  },[roomId,userKey]);
  useEffect(() => {
    if(!roomId || !userKey) return; let live=true;
    void rpc<{user_id:string;code:string}[]>('chat_bubble_styles',{p_room:roomId,p_users:userKey.split(',').slice(-200)})
      .then(rows => { if(live) setBubbleCodes(Object.fromEntries(rows.map(r => [r.user_id,r.code]))); }).catch(() => {});
    return () => { live=false; };
  },[roomId,userKey]);
  useEffect(() => {
    if(!stickerKey) return; let live=true;
    void supabase().from('chat_stickers').select('id,label,emoji,object_path,premium,shape').in('id',stickerKey.split(',')).then(({data}: {data: unknown}) => {
      if(live) setStickers(Object.fromEntries(((data || []) as Sticker[]).map(s => [s.id,s])));
    }); return () => { live=false; };
  },[stickerKey]);
  useEffect(() => {
    if(!messageKey) { setReactions([]); return; } let live=true;
    const load=() => { void supabase().from('chat_reactions').select('*').in('message_id',messageKey.split(',')).then(({data}: {data: unknown}) => { if(live) setReactions((data || []) as Reaction[]); }); };
    load(); const timer=setInterval(load,10000); return () => { live=false; clearInterval(timer); };
  },[messageKey]);
  useEffect(() => { if(stick.current && box.current) box.current.scrollTop=box.current.scrollHeight; },[messages,stick]);
  async function older() {
    if(!roomId || !messages.length) return;
    const el=box.current, height=el?.scrollHeight || 0;
    const {data,error}=await supabase().from('chat_messages').select('*').eq('room_id',roomId).lt('id',messages[0].id).order('id',{ascending:false}).limit(PAGE);
    if(error) return toast.err(error.message);
    stick.current=false; merge((data || []) as Message[]); setMore((data || []).length===PAGE);
    requestAnimationFrame(() => { if(el) el.scrollTop+=el.scrollHeight-height; });
  }
  async function post(url?: string, sticker?: string) {
    if(!roomId || busy) return;
    setBusy(true);
    try {
      const id=sticker ? await rpc<number>('send_chat_sticker',{p_room:roomId,p_sticker:sticker,p_reply:reply?.id || null}) :
        await rpc<number>('send_message',{p_room:roomId,p_body:url?'':text,p_image:url || null,p_reply:reply?.id || null});
      if(!url && !sticker) setText('');
      setReply(null); stick.current=true;
      const {data}=await supabase().from('chat_messages').select('*').eq('id',id).maybeSingle();
      if(data) merge([data as Message]);
    } catch(e: any) { toast.err(e.message); throw e; } finally { setBusy(false); }
  }
  async function upload(f: Blob, audio: boolean, views=0) {
    if(!me) return;
    const mime=f.type.split(';')[0], ext: Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg'};
    if(!ext[mime] || f.size>3145728 || (audio ? !mime.startsWith('audio/') : !mime.startsWith('image/'))) { toast.err('الملف غير مدعوم أو أكبر من 3 ميغابايت'); throw new Error('Invalid file'); }
    setBusy(true);
    try {
      const path=me.id+'/'+crypto.randomUUID()+'.'+ext[mime];
      const bucket=views?'chat-once':'chat';
      const {error}=await supabase().storage.from(bucket).upload(path,f,{contentType:mime});
      if(error) throw new Error(cleanError(error.message));
      const url=views?null:supabase().storage.from('chat').getPublicUrl(path).data.publicUrl;
      const id=views ? await rpc<number>('send_limited_image',{p_room:roomId,p_path:path,p_views:views,p_reply:reply?.id || null}) :
        await rpc<number>('send_message',{p_room:roomId,p_body:'',p_image:url,p_reply:reply?.id || null});
      setReply(null); stick.current=true;
      const {data}=await supabase().from('chat_messages').select('*').eq('id',id).maybeSingle(); if(data) merge([data as Message]);
    } catch(e: any) { toast.err(e.message); throw e; } finally { setBusy(false); }
  }
  async function action(fn: string,args: Record<string,unknown>) {
    setMenu(null);
    try { await rpc(fn,args); if(roomId) { const {data}=await supabase().from('chat_messages').select('*').eq('room_id',roomId).order('id',{ascending:false}).limit(40); merge((data || []) as Message[]); } }
    catch(e: any) { toast.err(e.message); }
  }
  const byId=useMemo(() => new Map(messages.map(m => [m.id,m])),[messages]);
  if(!room) return <CommunityLobby openRoom={r => enter(r)} premium={premium} refreshPremium={refreshPremium} />;
  const selectedStyle=menu && styles[menu.user_id];
  const pinned=[...messages].reverse().find(m => m.pinned_at && !m.deleted);
  return <div className="cc-chat cc-chat-v5 cc-chat-v65 cc-chat-v91 cc-chat-v92" style={{background}}>
    <ChatActivity />
    <header className="cc-chat-head"><LocalizedButton className="iconbtn" onClick={() => {
      if(window.history.state?.communityRoom) window.history.back();
      else { window.history.replaceState(null,'','/chat'); setRoom(null); }
    }} aria-label="رجوع"><HubIcon name="back" /></LocalizedButton>
      <span className="cc-head-icon" aria-hidden>{room.icon || '💬'}</span>
      <div className="grow"><b>{room.name}</b><small>● {online} <Localized text={"متصل الآن"} /></small></div>
      <LocalizedButton className="iconbtn" onClick={()=>setPanel('members')} aria-label="أعضاء الغرفة"><HubIcon name="user"/></LocalizedButton>
      <LocalizedButton className="iconbtn" onClick={() => setPanel('settings')} aria-label="إعدادات الشات"><HubIcon name="settings" /></LocalizedButton>
    </header>
    {pinned && <button className="cc-pin" onClick={e => openMenu(pinned,e.currentTarget.getBoundingClientRect())}>📌 {pinned.body || 'رسالة مثبتة'}</button>}
    <div ref={box} className="cc-messages" onScroll={e => { const el=e.currentTarget; stick.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;setAtBottom(stick.current); }}>
      {more && <button className="btn sm ghost cc-older" onClick={older}><Localized text={"رسائل أقدم"} /></button>}
      {loading && <p className="muted center"><Localized text={"جارٍ التحميل…"} /></p>}
      {!loading && !messages.length && <p className="muted center"><Localized text={"ابدأ الحوار في هذه الغرفة."} /></p>}
      {messages.filter(m => !hidden.has(m.id)).map((m,i,filtered) => {
        const s=styles[m.user_id], mine=m.user_id===me?.id, q=m.reply_to ? byId.get(m.reply_to) || quotes[m.reply_to] : null;
        const first=!sameChatGroup(filtered[i-1],m),last=!sameChatGroup(m,filtered[i+1]);
        const newDay=!filtered[i-1]||chatDay(filtered[i-1].created_at)!==chatDay(m.created_at);
        const mediaOnly=!m.deleted && !!(m.image_views || m.sticker_id || (m.image_url && !isAudio(m.image_url))) && (!m.body || !!m.image_views);
        const seen=markers.filter(x=>x.message_id===m.id);
        return <Fragment key={m.id}>{newDay&&<div className="cc-day-divider"><span>{new Intl.DateTimeFormat('ar',{day:'numeric',month:'short',year:'numeric'}).format(new Date(m.created_at))}</span></div>}
         <div data-message-id={m.id} className={'cc-msg-row '+(mine?'mine ':'')+(first?'group-start ':'group-follow ')+(last?'group-end':'')}>
          <div className="cc-msg-avatar">{first && <MentionAvatar href={'/u/'+(s?.username || '')} username={s?.username} onMention={name => setMentionRequest({name,id:Date.now()})}><ChatAvatar name={s?.display_name || s?.username} url={s?.avatar_url} frame={s?.equipped_frame} cosmetic={s?.cosmetic_frame} premium={s?.premium} size={34} /></MentionAvatar>}</div>
          <div className={'cc-msg-content '+(s?.premium?'premium ':'')+(mine?'mine':'')}>
            {first && <div className="cc-msg-name"><b>{s?.display_name || s?.username || 'عضو'}</b>
              {s && s.role!=='member' && <span className="cc-role">{roomRole(s.role)}</span>}
              {s?.premium && <span className="cc-gold">👑</span>}{s?.equipped_title && <span className="cc-title">{s.equipped_title}</span>}</div>}
            <MessageGesture onMenu={rect => { if(!m.deleted) openMenu(m,rect); }} onReply={() => { if(!m.deleted) setReply(m); }}
              onHeart={() => { if(!m.deleted && me) { void rpc('heart_message',{p_id:m.id}).then(() => {
                setReactions(old => [...old.filter(r => !(r.message_id===m.id && r.user_id===me.id)),{message_id:m.id,user_id:me.id,emoji:'❤️'}]);
              }).catch(e => toast.err(e.message)); } }}>
            <div className={(mediaOnly?'cc-media-message ':'cc-bubble ')+(m.sticker_id?'sticker-bubble ':'')}
              style={!mediaOnly && s?.premium?bubbleStyle(bubbleCodes[m.user_id]):undefined}>
              {m.deleted ? <i><Localized text={"تم حذف الرسالة"} /></i> : <>
                {q && !q.deleted && <span className="cc-quoted">↪ {styles[q.user_id]?.username}: {q.body || 'مرفق'}</span>}
                {m.sticker_id && stickers[m.sticker_id] && <StickerArt sticker={stickers[m.sticker_id]} />}
                {m.image_url && isAudio(m.image_url) && <VoiceMessage src={m.image_url} />}
                {!!m.image_views && <ChatImage messageId={m.id} views={m.image_views}/>}
                {m.image_url && !isAudio(m.image_url) && <ChatImage messageId={m.id} src={m.image_url}/>}
                {m.body && !m.image_views && <span className="cc-message-text"><TextBody text={m.body} /></span>}
              </>}
            </div>
            </MessageGesture>
            {(last||reactions.some(r=>r.message_id===m.id))&&<div className="cc-meta">{last&&<span>{time(m.created_at)}</span>}{m.edited_at?<span><Localized text={"معدلة"} /></span>:null}
              {EMOJIS.map(em => { const list=reactions.filter(r => r.message_id===m.id && r.emoji===em); return list.length ? <button key={em} className={list.some(r => r.user_id===me?.id)?'reacted':''} onClick={() => action('react_message',{p_id:m.id,p_emoji:em})}>{em} {list.length}</button> : null; })}</div>}
            {!!seen.length && <div className="cc-seen" aria-label="شاهد الرسالة">{seen.slice(0,6).map(x=>
              <span key={x.user_id} title={x.name}><Avatar name={x.name} url={x.avatar_url} size={18}/></span>)}
              {seen.length>6 && <small>+{seen.length-6}</small>}</div>}
          </div>
        </div></Fragment>;
      })}
    </div>
    {!atBottom&&<button className="cc-jump-latest" onClick={()=>{if(box.current)box.current.scrollTo({top:box.current.scrollHeight,behavior:'smooth'});stick.current=true;setAtBottom(true);}}>↓ آخر الرسائل</button>}
    {typing.length>0 && <small className="cc-typing">{typing.slice(0,3).join('، ')} <Localized text={"يكتب الآن…"} /></small>}
    {me && <CommunityComposer userId={me.id} text={text} setText={changeText} busy={busy} premium={premium} canMentionAll={canManage && !room.is_direct} mentionRequest={mentionRequest}
      reply={reply ? (styles[reply.user_id]?.username || 'عضو')+': '+(reply.body.slice(0,50)||'مرفق') : null}
      clearReply={() => setReply(null)} send={() => { if(text.trim()) void post().catch(() => {}); }}
      image={(f,v) => upload(f,false,v)} voice={f => upload(f,true)}
      sticker={id => post(undefined,id)} error={toast.err} />}
    {panel==='members' && <RoomMembers room={room} onClose={() => setPanel(null)} onChanged={() => {
      void supabase().from('chat_rooms').select('id,name,description,icon,owner_id,visibility,is_direct').eq('id',room.id).eq('active',true).maybeSingle().then(({data}: {data: unknown}) => {
        if(data) setRoom(data as CommunityRoom); else { setPanel(null); window.history.back(); }
      });
    }} />}
    {panel==='saved' && <Modal title="الرسائل المحفوظة في الغرفة" onClose={() => setPanel(null)}>
      {saved.length===0 && <p className="muted"><Localized text={"لا توجد رسائل محفوظة."} /></p>}
      {saved.map(m => <button key={m.id} className="cc-room-card" onClick={e => { setPanel(null); openMenu(m,e.currentTarget.getBoundingClientRect()); }}>
        <span className="grow">{styles[m.user_id]?.username || 'عضو'} · {m.body.slice(0,80) || 'مرفق'}</span></button>)}
    </Modal>}
    {panel==='settings' && <ChatSettings prefs={prefs} onChange={setPrefs} onClose={() => setPanel(null)} onError={toast.err}>
      <div className="row"><button className="btn ghost" onClick={()=>setPanel('members')}>الأعضاء · {online}</button>
        <button className="btn ghost" onClick={async()=>{try {setSaved(await rpc<Message[]>('saved_chat_messages',{p_room:room.id}));setPanel('saved');}catch(e:any){toast.err(e.message);}}}><Localized text={"المحفوظات"} /></button></div>
    </ChatSettings>}
    {forward && <Modal title="إعادة توجيه الرسالة" onClose={() => setForward(null)}>
      <p className="muted"><Localized text={"اختر غرفة لإرسال نسخة من الرسالة إليها."} /></p>
      {destinations.map(r => <button className="btn ghost" key={r.id} onClick={async () => {
        if(!window.confirm('إرسال نسخة إلى '+r.name+'؟')) return;
        try { await rpc('forward_chat_message',{p_id:forward.id,p_room:r.id}); toast.ok('تمت إعادة التوجيه'); setForward(null); }
        catch(e:any) { toast.err(e.message); }
      }}>{r.icon} {r.name}</button>)}
      {!destinations.length && <p className="muted"><Localized text={"لا توجد غرف أخرى متاحة."} /></p>}
    </Modal>}
    {menu && <MessagePopup rect={menuRect} onClose={() => { setMenu(null); setEdit(null); }}>
      <div className="cg-reaction-bar">{EMOJIS.map(em => <button key={em} onClick={() => action('react_message',{p_id:menu.id,p_emoji:em})}>{em}</button>)}</div>
      <div className="cg-actions"><small>{time(menu.created_at)} · {selectedStyle?.username || 'رسالة'}</small>
      <button className="btn ghost" onClick={() => { setReply(menu); setMenu(null); }}><Localized text={"↪ رد"} /></button>
      <button className="btn ghost" onClick={() => startForward(menu)}><Localized text={"➤ إعادة توجيه"} /></button>
      <button className="btn ghost" onClick={async () => {
        try { await rpc('hide_chat_message',{p_id:menu.id}); setHidden(old => new Set([...old,menu.id])); setMenu(null); toast.ok('أُخفيت الرسالة لديك'); }
        catch(e:any) { toast.err(e.message); }
      }}><Localized text={"إخفاء لدي"} /></button>
      <button className="btn ghost" onClick={async () => { try { const ok=await rpc<boolean>('save_chat_message',{p_id:menu.id}); toast.ok(ok?'تم حفظ الرسالة':'أزيلت من المحفوظات'); setMenu(null); } catch(e: any) { toast.err(e.message); } }}><Localized text={"☆ حفظ الرسالة"} /></button>
      {!!menu.body && <button className="btn ghost" onClick={async () => { try { await navigator.clipboard.writeText(menu.body); toast.ok('تم النسخ'); setMenu(null); } catch { toast.err('تعذر النسخ'); } }}><Localized text={"نسخ النص"} /></button>}
      {menu.user_id!==me?.id && <button className="btn ghost" onClick={() => { setText(t => (t+' @'+(selectedStyle?.username || '')+' ').trimStart().slice(0,500)); setMenu(null); }}>@ منشن</button>}
      {menu.user_id===me?.id && !!menu.body && !menu.sticker_id && <button className="btn ghost" onClick={() => { setEdit(menu.body); }}><Localized text={"تعديل النص"} /></button>}
      {canManage && <button className="btn ghost" onClick={() => action('pin_message',{p_id:menu.id})}><Localized text={"📌 تثبيت أو إلغاء التثبيت"} /></button>}
      {selectedStyle && <Link className="btn ghost" href={'/u/'+selectedStyle.username}><Localized text={"عرض الملف"} /></Link>}
      {menu.user_id!==me?.id && <button className="btn ghost" onClick={() => {
        if(window.confirm('سيُرسل محتوى الرسالة المبلّغ عنها إلى الإدارة للمراجعة. متابعة؟')) {
          const reason=window.prompt('سبب البلاغ (اختياري)') || null; void action('report_message',{p_id:menu.id,p_reason:reason});
        }
      }}><Localized text={"إبلاغ"} /></button>}
      {(menu.user_id===me?.id || canManage) && <button className="btn danger" onClick={() => action('delete_message',{p_id:menu.id})}><Localized text={"حذف الرسالة"} /></button>}
      {edit!==null && <div className="stack"><textarea className="input" value={edit} maxLength={500} onChange={e => setEdit(e.target.value)} />
        <button className="btn" onClick={() => { void action('edit_chat_message',{p_id:menu.id,p_body:edit}); setEdit(null); }}><Localized text={"حفظ"} /></button>
        <button className="btn ghost" onClick={() => setEdit(null)}><Localized text={"إلغاء"} /></button></div>}
      </div>
    </MessagePopup>}
  </div>;
}
