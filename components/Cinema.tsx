'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
import { CinemaYoutube } from './CinemaYoutube';
import { useCinemaPresence } from './CinemaPresence';
import Link from 'next/link';

const ROOM='00000000-0000-4000-8000-000000000065';
type Session={session_id:string;host_id:string;source:'youtube'|'device';video_id:string|null;playing:boolean;position_seconds:number;changed_at:string};
type State={session:Session|null;viewers:{id:string;name:string}[]};
type Result={run_id:string;seconds:number;audience_minutes:number;viewers:number;points:number;exp:number};
type Preview={seconds:number;points:number;exp:number;point_rate:number;exp_rate:number;max_points:number;max_exp:number};
type Msg={id:number;user_id:string;body:string;created_at:string};
type Signal={from:string;to?:string;kind:'ready'|'offer'|'answer'|'ice';sdp?:RTCSessionDescriptionInit;ice?:RTCIceCandidateInit};
type CaptureVideo=HTMLVideoElement & {captureStream?:()=>MediaStream};
function youtubeId(s:string) {
  try {
    const u=new URL(s);
    if(u.hostname==='youtu.be') return u.pathname.slice(1).split('/')[0];
    if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(u.hostname))
      return u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/)?.[1] || '';
  } catch {}
  return '';
}
export function Cinema({onSessionChange}:{onSessionChange?:(active:boolean)=>void}) {
  const {me,refresh}=useMe(), toast=useToast();
  const [state,setState]=useState<State>({session:null,viewers:[]});
  const [link,setLink]=useState(''), [file,setFile]=useState<File|null>(null), [localUrl,setLocalUrl]=useState('');
  const [mode,setMode]=useState<'youtube'|'device'>('youtube'), [busy,setBusy]=useState(false);
  const [stream,setStream]=useState<MediaStream|null>(null), [result,setResult]=useState<Result|null>(null);
  const [messages,setMessages]=useState<Msg[]>([]), [text,setText]=useState('');
  const [names,setNames]=useState<Record<string,string>>({});
  const [viewerOpen,setViewerOpen]=useState(false);
  const [suggestions,setSuggestions]=useState<{username:string;display_name:string|null}[]>([]);
  const [theater,setTheater]=useState(false);
  const [stoppedId,setStoppedId]=useState<string|null>(null);
  const [preview,setPreview]=useState<Preview|null>(null),[previewAt,setPreviewAt]=useState(0),[now,setNow]=useState(0);
  const stopped=useRef<string|null>(null);
  const screen=useRef<HTMLDivElement>(null);
  const video=useRef<CaptureVideo>(null), remote=useRef<HTMLVideoElement>(null), channel=useRef<RealtimeChannel|null>(null);
  const peers=useRef(new Map<string,RTCPeerConnection>()), pendingIce=useRef(new Map<string,RTCIceCandidateInit[]>());
  const session=state.session, host=!!session && session.host_id===me?.id;
  const watching=!!session&&(host||stoppedId!==session.session_id);
  useEffect(()=>{onSessionChange?.(watching);},[watching,onSessionChange]);
  const presence=useCinemaPresence(watching?session?.session_id:undefined,me);
  const viewers=presence.connected?presence.viewers:state.viewers;
  const mention=text.match(/@([a-zA-Z0-9_]{0,30})$/);
  const mentionQuery=mention?.[1];
  useEffect(()=>{
    if(mentionQuery===undefined){setSuggestions([]);return;}
    let active=true;
    const timer=setTimeout(async()=>{
      const {data}=await supabase().from('profiles').select('username,display_name')
        .eq('banned',false).ilike('username',mentionQuery+'%').limit(6);
      if(active)setSuggestions(data||[]);
    },180);
    return ()=>{active=false;clearTimeout(timer);};
  },[mentionQuery]);
  useEffect(()=>{
    if(!session?.session_id || !me?.id || !watching)return;
    const sid=session.session_id;
    void rpc('cinema_tick',{p_session:sid,p_visible:document.visibilityState==='visible'}).catch(()=>{});
    return ()=>{void rpc('cinema_leave',{p_session:sid}).catch(()=>{});};
  },[session?.session_id,me?.id,watching]);
  function insertMention(name:string){setText(t=>t.replace(/@[a-zA-Z0-9_]{0,30}$/,'@'+name+' '));setSuggestions([]);}
  function renderBody(body:string){
    return body.split(/(@الكل|@[a-zA-Z0-9_]{1,30})/g).map((part,i)=>
      part==='@الكل'?<b key={i}>{part}</b>:part.startsWith('@')?<Link key={i} href={'/u/'+encodeURIComponent(part.slice(1))}>{part}</Link>:part);
  }
  const applyState=useCallback((s:State)=>{
    const id=s.session?.session_id;
    let off:string|null=null;
    try{if(id&&sessionStorage.getItem('cinema-stopped-'+id)==='1')off=id;}catch{}
    stopped.current=off;setStoppedId(off);setState(s);
  },[]);
  const load=useCallback(async()=>{
    try {const s=await rpc<State|null>('cinema_state'); if(s) applyState(s);}catch{}
  },[applyState]);
  useEffect(()=>{
    if(!me?.id)return;
    const t=setInterval(()=>void load(),3000);return ()=>clearInterval(t);
  },[me?.id,load]);
  useEffect(()=>{
    const change=()=>{if(!document.fullscreenElement)setTheater(false);};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setTheater(false);};
    document.addEventListener('fullscreenchange',change);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('fullscreenchange',change);document.removeEventListener('keydown',key);};
  },[]);
  async function fullscreen() {
    if(theater || document.fullscreenElement){if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});setTheater(false);return;}
    try {if(!screen.current?.requestFullscreen)throw new Error('unsupported');await screen.current.requestFullscreen();setTheater(true);}
    catch {setTheater(true);}
  }
  useEffect(()=>{
    if(!me?.id)return;
    let live=true;
    const tick=async()=>{
      try {
        const s=await rpc<State>('cinema_state'); if(!live || !s)return;
        applyState(s);
        const sid=s.session?.session_id;
        if(sid&&stopped.current!==sid){
          await rpc('cinema_tick',{p_session:sid,p_visible:document.visibilityState==='visible'});
          const p=await rpc<Preview|null>('cinema_reward_preview',{p_session:sid});
          if(live){setPreview(p);setPreviewAt(Date.now());setNow(Date.now());}
        }else {if(!sid)await rpc('cinema_tick',{p_session:null,p_visible:false});if(live)setPreview(null);}
        const pending=await rpc<Result[]>('cinema_pending_results');
        if(live && pending.length) setResult(old=>old || pending[0]);
      }catch{}
    };
    void tick();const t=setInterval(tick,15000);return ()=>{live=false;clearInterval(t);};
  },[me?.id,applyState]);
  useEffect(()=>{if(!watching)return;const t=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(t);},[watching]);
  useEffect(()=>{
    if(!file){setLocalUrl('');return;}
    const u=URL.createObjectURL(file);setLocalUrl(u);return ()=>URL.revokeObjectURL(u);
  },[file]);
  useEffect(()=>()=>{stream?.getTracks().forEach(t=>t.stop());},[stream]);
  useEffect(()=>{
    if(!me?.id || !session || session.source!=='device' || !watching) return;
    const sb=supabase(), id=me.id, hostId=session.host_id;
    const ch=sb.channel('cinema-'+session.session_id);
    channel.current=ch;
    const send=(p:Signal)=>{void ch.send({type:'broadcast',event:'signal',payload:p});};
    const make=(peerId:string)=>{
      const existing=peers.current.get(peerId);if(existing)return existing;
      const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      peers.current.set(peerId,pc);
      pc.onicecandidate=e=>{if(e.candidate)send({from:id,to:peerId,kind:'ice',ice:e.candidate.toJSON()});};
      pc.ontrack=e=>{if(remote.current) {remote.current.srcObject=e.streams[0] || new MediaStream([e.track]);void remote.current.play().catch(()=>{});}};
      return pc;
    };
    const flush=async(pc:RTCPeerConnection,from:string)=>{
      for(const ice of pendingIce.current.get(from)||[]) await pc.addIceCandidate(ice).catch(()=>{});
      pendingIce.current.delete(from);
    };
    ch.on('broadcast',{event:'signal'},async({payload}:{payload:unknown})=>{
      const p=payload as Signal;if(p.to && p.to!==id || p.from===id)return;
      try {
        if(id===hostId && p.kind==='ready' && stream) {
          const old=peers.current.get(p.from);old?.close();peers.current.delete(p.from);
          const pc=make(p.from);stream.getTracks().forEach(t=>pc.addTrack(t,stream));
          await pc.setLocalDescription(await pc.createOffer());
          send({from:id,to:p.from,kind:'offer',sdp:pc.localDescription!.toJSON()});
        } else if(id!==hostId && p.from===hostId && p.kind==='offer' && p.sdp) {
          const pc=make(hostId);await pc.setRemoteDescription(p.sdp);await flush(pc,hostId);
          await pc.setLocalDescription(await pc.createAnswer());
          send({from:id,to:hostId,kind:'answer',sdp:pc.localDescription!.toJSON()});
        } else if(id===hostId && p.kind==='answer' && p.sdp) {
          const pc=peers.current.get(p.from);if(pc){await pc.setRemoteDescription(p.sdp);await flush(pc,p.from);}
        } else if(p.kind==='ice' && p.ice && (id===hostId || p.from===hostId)) {
          const pc=peers.current.get(p.from);
          if(pc?.remoteDescription) await pc.addIceCandidate(p.ice).catch(()=>{});
          else pendingIce.current.set(p.from,[...(pendingIce.current.get(p.from)||[]),p.ice]);
        }
      }catch{}
    }).subscribe((status:string)=>{if(status==='SUBSCRIBED' && id!==hostId)send({from:id,kind:'ready'});});
    const retry=setInterval(()=>{if(id!==hostId && !remote.current?.srcObject)send({from:id,kind:'ready'});},5000);
    return ()=>{clearInterval(retry);void sb.removeChannel(ch);channel.current=null;
      peers.current.forEach(p=>p.close());peers.current.clear();pendingIce.current.clear();};
  },[me?.id,session?.session_id,session?.host_id,session?.source,stream,watching]);
  useEffect(()=>{
    if(!me?.id)return;
    const sb=supabase();let live=true;
    const fetchMessages=async()=>{
      const {data}=await sb.from('chat_messages').select('id,user_id,body,created_at').eq('room_id',ROOM).eq('deleted',false).order('id',{ascending:false}).limit(50);
      if(!live)return;const rows=((data||[]) as Msg[]).reverse();setMessages(rows);
      if(rows.length) {
        try {const ss=await rpc<{id:string;username:string;display_name:string|null}[]>('chat_member_styles',{p_room:ROOM,p_users:[...new Set(rows.map(m=>m.user_id))]});
          if(live)setNames(Object.fromEntries(ss.map(s=>[s.id,s.display_name || s.username]))); }catch{}
      }
    };
    void fetchMessages();const t=setInterval(fetchMessages,5000);
    return ()=>{live=false;clearInterval(t);};
  },[me?.id]);
  async function start() {
    if(busy)return;
    const id=mode==='youtube'?youtubeId(link):null;
    if(mode==='youtube' && !/^[\w-]{11}$/.test(id||''))return toast.err('أدخل رابط يوتيوب صالحاً');
    if(mode==='device' && (!file || !video.current))return toast.err('اختر ملف فيديو أو صوت');
    setBusy(true);
    try {
      if(mode==='device') {
        const el=video.current!;await el.play();
        const captured=el.captureStream?.();
        if(!captured) {el.pause();throw new Error('هذا المتصفح لا يدعم بث ملفات الجهاز. استخدم Chrome أو Edge على الكمبيوتر.');}
        setStream(captured);
      }
      await rpc('cinema_start',{p_source:mode,p_video:id});await load();
    }catch(e:any){setStream(null);video.current?.pause();toast.err(e.message);}finally{setBusy(false);}
  }
  async function stop() {
    if(!session)return;
    try {
      await rpc('cinema_tick',{p_session:session.session_id,p_visible:document.visibilityState==='visible'});
      await rpc('cinema_stop',{p_session:session.session_id});
      stream?.getTracks().forEach(t=>t.stop());setStream(null);video.current?.pause();
      await load();const r=await rpc<Result[]>('cinema_pending_results');if(r.length)setResult(r[0]);await refresh();
    }catch(e:any){toast.err(e.message);}
  }
  async function stopWatching(){
    if(!session||host)return;
    const sid=session.session_id;
    stopped.current=sid;setStoppedId(sid);setPreview(null);
    try{sessionStorage.setItem('cinema-stopped-'+sid,'1');}catch{}
    try{await rpc('cinema_leave',{p_session:sid});toast.ok('توقفت المشاهدة. التقدير: '+estimatePoints+' نقطة و'+estimateExp+' خبرة.');}
    catch(e:any){toast.err(e.message||'تعذر تسجيل المغادرة');}
  }
  async function resumeWatching(){
    if(!session)return;
    try{await rpc('cinema_tick',{p_session:session.session_id,p_visible:document.visibilityState==='visible'});
      sessionStorage.removeItem('cinema-stopped-'+session.session_id);stopped.current=null;setStoppedId(null);
      const p=await rpc<Preview|null>('cinema_reward_preview',{p_session:session.session_id});setPreview(p);setPreviewAt(Date.now());setNow(Date.now());
    }catch(e:any){toast.err(e.message);}
  }
  const elapsed=preview&&watching&&session?.playing&&document.visibilityState==='visible'?Math.min(20,Math.max(0,Math.floor((now-previewAt)/1000))):0;
  const seconds=(preview?.seconds||0)+elapsed;
  const extraMinutes=preview?Math.floor(seconds/60)-Math.floor(preview.seconds/60):0;
  const estimatePoints=preview?Math.min(preview.max_points,preview.points+extraMinutes*preview.point_rate):0;
  const estimateExp=preview?Math.min(preview.max_exp,preview.exp+extraMinutes*preview.exp_rate):0;
  async function control(playing:boolean) {
    if(!session)return;
    const pos=session.source==='device' ? Math.floor(video.current?.currentTime || 0) :
      session.position_seconds+(session.playing?Math.floor((Date.now()-Date.parse(session.changed_at))/1000):0);
    try {
      await rpc('cinema_update',{p_session:session.session_id,p_playing:playing,p_position:pos});
      if(session.source==='device') {if(playing)void video.current?.play().catch(()=>{});else video.current?.pause();}
      await load();
    }catch(e:any){toast.err(e.message);}
  }
  async function publish(playing:boolean,seconds:number) {
    if(!session || !host)return;
    try {await rpc('cinema_update',{p_session:session.session_id,p_playing:playing,p_position:seconds});await load();}
    catch(e:any){toast.err(e.message);}
  }
  async function send() {
    if(!text.trim())return;
    try {await rpc('send_message',{p_room:ROOM,p_body:text.trim(),p_image:null,p_reply:null});setText('');}
    catch(e:any){toast.err(e.message);}
  }
  if(!me)return <p><Localized text={"سجّل الدخول لفتح السينيما."} /></p>;
  return <div className="cinema-page cinema-v91 stack">
    <div className="cinema-heading"><span className="eyebrow">ZAIN7 CINEMA</span><div className="row between"><h1><Localized text={"🎬 السينيما"} /></h1><button className="btn ghost" onClick={()=>setViewerOpen(true)}>المشاهدون · {viewers.length}</button></div></div>
    <div ref={screen} className={'cinema-screen '+(theater?'cinema-theater':'')}>
      {session&&!watching?<div className="cinema-empty"><Localized text={"أوقفت المشاهدة"} /> <button className="btn" onClick={()=>void resumeWatching()}><Localized text={"العودة للمشاهدة"} /></button></div> :
       session?.source==='youtube' && session.video_id ? <CinemaYoutube key={session.session_id} videoId={session.video_id} timeline={session} host={host}
        onControl={(playing,pos)=>void publish(playing,pos)} onEnd={()=>{if(host)void stop();}}/> :
        ((host && session?.source==='device') || (!session && mode==='device' && localUrl)) ? <video ref={video} src={localUrl} controls={!session} playsInline onEnded={()=>void stop()} /> :
        session?.source==='device' ? <><video ref={remote} autoPlay playsInline controls /><small><Localized text={"إذا لم يبدأ الصوت اضغط تشغيل."} /></small></> :
        <div className="cinema-empty"><Localized text={"لا يوجد بث نشط حالياً"} /></div>}
      {(session || localUrl) && <button className="cinema-fullscreen" onClick={()=>void fullscreen()} aria-label={theater?'خروج من الشاشة الكاملة':'شاشة كاملة'}>
        {theater?'✕ خروج':'⛶ شاشة كاملة'}</button>}
      {session&&watching&&!host&&<LocalizedButton className="cinema-stop-view" onClick={()=>void stopWatching()} aria-label="إيقاف المشاهدة">×</LocalizedButton>}
    </div>
    {session&&watching&&<section className="cinema-rewards"><div><small><Localized text={"رصيدك الحالي"} /></small><b>⭐ {me.xp_balance}</b></div>
      <div><small><Localized text={"خبرتك الحالية"} /></small><b>✦ {me.exp}</b></div><div><small><Localized text={"مكافأة متوقعة"} /></small><b>+{estimatePoints} نقطة · +{estimateExp} <Localized text={"خبرة"} /></b></div>
      <div><small><Localized text={"مدة المشاهدة"} /></small><b dir="ltr">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</b></div>
      <small><Localized text={"التقدير قبل التسوية وقد يتغير حسب الحدود وإعدادات الإدارة."} /></small></section>}
    {host && session && <div className="row">{session.source==='device' && <button className="btn ghost" onClick={()=>void control(!session.playing)}>{session.playing?'إيقاف مؤقت':'متابعة'}</button>}
      <button className="btn danger" onClick={()=>void stop()}><Localized text={"إنهاء البث وعرض المكافأة"} /></button></div>}
    {!session && me.level<15 && <p className="muted"><Localized text={"يمكنك المشاهدة الآن. بدء البث متاح من المستوى 15."} /></p>}
    {!session && me.level>=15 && <section className="card stack"><h2><Localized text={"بدء بث"} /></h2>
      <div className="row"><button className={'btn '+(mode==='youtube'?'':'ghost')} onClick={()=>setMode('youtube')}><Localized text={"يوتيوب"} /></button>
        <button className={'btn '+(mode==='device'?'':'ghost')} onClick={()=>setMode('device')}><Localized text={"فيديو أو موسيقى من الجهاز"} /></button></div>
      {mode==='youtube'?<LocalizedInput className="input" placeholder="رابط يوتيوب" value={link} onChange={e=>setLink(e.target.value)}/>:
        <><input type="file" accept="video/*,audio/*" onChange={e=>setFile(e.target.files?.[0]||null)}/>
          {localUrl && <small className="muted"><Localized text={"الملف جاهز للعرض أعلاه."} /></small>}</>}
      <button className="btn" disabled={busy} onClick={()=>void start()}><Localized text={"بدء البث"} /></button>
      <small className="muted"><Localized text={"بث الجهاز يعتمد على دعم المتصفح واتصال المشاركين. استخدم مواد تملك حق عرضها."} /></small>
    </section>}
    <section className="card stack"><h2><Localized text={"محادثة السينيما"} /></h2><div className="cinema-messages">
      {messages.map(m=><div key={m.id}><b>{names[m.user_id] || 'عضو'} </b><span>{renderBody(m.body)}</span></div>)}</div>
      {mentionQuery!==undefined && <div className="cinema-tag-suggestions">
        {host && <button type="button" onClick={()=>insertMention('الكل')}>@الكل</button>}
        {suggestions.map(s=><button type="button" key={s.username} onClick={()=>insertMention(s.username)}>{s.display_name||s.username} @{s.username}</button>)}
      </div>}
      <form className="row" onSubmit={e=>{e.preventDefault();void send();}}><LocalizedInput className="input grow" maxLength={500} value={text} onChange={e=>setText(e.target.value)} placeholder="اكتب رسالة"/>
        <button className="btn" disabled={!text.trim()}><Localized text={"إرسال"} /></button></form></section>
    {viewerOpen && <Modal title="مشاهدو السينيما" onClose={()=>setViewerOpen(false)}>
      {viewers.length?viewers.map(v=><p key={v.id}>{v.name}</p>):<p><Localized text={"لا يوجد مشاهدون حالياً."} /></p>}</Modal>}
    {result && <Modal title="ملخص مكافأة البث" onClose={()=>{void rpc('cinema_ack',{p_run:result.run_id});setResult(null);}}>
      <p><Localized text={"مدة نشاطك"} /> {Math.floor(result.seconds/60)} دقيقة و{result.seconds%60} <Localized text={"ثانية"} /></p>
      <p><Localized text={"المشاهدون"} /> {result.viewers} <Localized text={"· مجموع دقائق المشاهدة"} /> {result.audience_minutes}</p>
      <div className="row"><span className="badge">⭐ +{result.points} <Localized text={"نقطة"} /></span><span className="badge blue">+{result.exp} EXP</span></div>
      <button className="btn" onClick={async()=>{await rpc('cinema_ack',{p_run:result.run_id});setResult(null);await refresh();}}><Localized text={"تم"} /></button>
    </Modal>}
  </div>;
}
