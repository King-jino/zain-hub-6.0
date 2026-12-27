'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import type { RealtimeChannel } from '@supabase/supabase-js';

type Person={id:string;name:string};
type Stroke={x:number;y:number;px:number;py:number;color:string;width:number};
type Round={number:number;artist:string;ends:number;winner:string|null};
type Chat={id:string;name:string;text:string};
const words=['قمر','قطة','كتاب','شجرة','سيارة','بحر','ساعة','منزل','نجمة','قلم','جبل','زهرة'];
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');
export function LiveDraw(){
 const {me}=useMe();
 const [room,setRoom]=useState(''),[input,setInput]=useState(''),[host,setHost]=useState(''),[publicRoom,setPublicRoom]=useState(false);
 const [rooms,setRooms]=useState<{code:string;name:string}[]>([]),[people,setPeople]=useState<Person[]>([]);
 const [round,setRound]=useState<Round|null>(null),[chat,setChat]=useState<Chat[]>([]),[scores,setScores]=useState<Record<string,number>>({});
 const [word,setWord]=useState(''),[guess,setGuess]=useState(''),[color,setColor]=useState('#28365c'),[width,setWidth]=useState(5),[erase,setErase]=useState(false);
 const [now,setNow]=useState(Date.now()),[status,setStatus]=useState(''),[advertise,setAdvertise]=useState(true);
 const canvas=useRef<HTMLCanvasElement>(null),channel=useRef<RealtimeChannel|null>(null),lines=useRef<Stroke[]>([]);
 const scoreRef=useRef<Record<string,number>>({}); scoreRef.current=scores;
 const last=useRef<{x:number;y:number}|null>(null),wordRef=useRef(''),roundRef=useRef<Round|null>(null);
 const id=me?.id||'',name=me?.display_name||me?.username||'';
 function draw(s:Stroke){const ctx=canvas.current?.getContext('2d');if(!ctx)return;
 ctx.globalCompositeOperation='source-over';ctx.strokeStyle=s.color;ctx.lineWidth=s.width;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(s.px,s.py);ctx.lineTo(s.x,s.y);ctx.stroke();}
 function resetCanvas(){lines.current=[];const c=canvas.current;c?.getContext('2d')?.clearRect(0,0,c.width,c.height);}
 function send(event:string,payload:object){void channel.current?.send({type:'broadcast',event,payload});}
 function applyRound(r:Round){roundRef.current=r;setRound(r);}
 useEffect(()=>{if(!room||!id)return;const sb=supabase();
 const ch=sb.channel('zain-draw-'+room,{config:{presence:{key:id}}});channel.current=ch;
 ch.on('presence',{event:'sync'},()=>{
  const state=ch.presenceState() as Record<string,Person[]>;
  setPeople(Object.values(state).flat().filter(p=>p.id&&p.name));
 }).on('broadcast',{event:'stroke'},({payload}:{payload:any})=>{const s=payload as Stroke;lines.current.push(s);draw(s);})
 .on('broadcast',{event:'clear'},()=>resetCanvas())
 .on('broadcast',{event:'round'},({payload}:{payload:any})=>{resetCanvas();applyRound(payload as Round);setWord('');wordRef.current='';})
 .on('broadcast',{event:'chat'},({payload}:{payload:any})=>{
  const m=payload as Chat;setChat(old=>[...old.slice(-99),m]);
  const r=roundRef.current;
  if(r?.artist===id && r.winner===null && Date.now()<r.ends && m.id!==id && wordRef.current &&
    m.text.trim().toLowerCase()===wordRef.current.toLowerCase()){
    const next={...r,winner:m.id};applyRound(next);setScores(old=>({...old,[m.id]:(old[m.id]||0)+Math.max(1,Math.ceil((r.ends-Date.now())/1000))}));
    send('won',{round:next,points:Math.max(1,Math.ceil((r.ends-Date.now())/1000))});
  }
 }).on('broadcast',{event:'won'},({payload}:{payload:any})=>{
  const r=payload.round as Round;applyRound(r);if(r.winner)setScores(old=>({...old,[r.winner!]:(old[r.winner!]||0)+Number(payload.points||0)}));
 }).on('broadcast',{event:'hello'},()=>{if(id===host)send('snapshot',{round:roundRef.current,lines:lines.current,scores:scoreRef.current});})
 .on('broadcast',{event:'snapshot'},({payload}:{payload:any})=>{
  if(id===host)return;
  resetCanvas();for(const s of (payload.lines||[]) as Stroke[]){lines.current.push(s);draw(s);}
  if(payload.round)applyRound(payload.round as Round);setScores(payload.scores||{});
 }).subscribe((s:string)=>{
  setStatus(s==='SUBSCRIBED'?'متصل':'جارٍ الاتصال…');
  if(s==='SUBSCRIBED'){void ch.track({id,name});send('hello',{});}
 });
 return ()=>{channel.current=null;void sb.removeChannel(ch);};
 },[room,id,name,host]);
 // Keep the room subscription stable while scores change.
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(t);},[]);
 function enter(create:boolean){
  const r=create?code():input.trim().toUpperCase();
  if(!/^[A-Z2-9]{6}$/.test(r)){setStatus('أدخل رمزاً من 6 أحرف أو أرقام');return;}
  setHost(create?id:'');setRoom(r);setRound(null);roundRef.current=null;setScores({});setChat([]);setPeople([]);resetCanvas();
  if(create && !advertise)setPublicRoom(false);else setPublicRoom(create);
 }
 function start(){
  const players=people.length?people:[{id,name}];const prev=roundRef.current;
  const artist=prev?players[(players.findIndex(p=>p.id===prev.artist)+1)%players.length].id:players[0].id;
  const r={number:(prev?.number||0)+1,artist,ends:Date.now()+60000,winner:null};
  resetCanvas();applyRound(r);setWord('');wordRef.current='';send('round',r);
 }
 function chooseWord(){const w=words[Math.floor(Math.random()*words.length)];wordRef.current=w;setWord(w);}
 function sendGuess(){if(!guess.trim()||!room)return;
 const m={id,name,text:guess.trim().slice(0,120)};setChat(old=>[...old.slice(-99),m]);send('chat',m);setGuess('');}
 function stroke(e:React.PointerEvent<HTMLCanvasElement>,begin:boolean){
  if(!round||round.artist!==id||round.winner||Date.now()>=round.ends)return;
  const rect=e.currentTarget.getBoundingClientRect(),p={x:(e.clientX-rect.left)*600/rect.width,y:(e.clientY-rect.top)*360/rect.height};
  if(begin){last.current=p;e.currentTarget.setPointerCapture(e.pointerId);return;}
  if(!last.current)return;
  const s={...p,px:last.current.x,py:last.current.y,color:erase?'#ffffff':color,width};
  last.current=p;lines.current.push(s);draw(s);send('stroke',s);
 }
 useEffect(()=>{
  if(!room||!publicRoom||!id)return;
  const sb=supabase(),ch=sb.channel('zain-arcade-lobby');
  const announce=()=>void ch.send({type:'broadcast',event:'room',payload:{code:room,name}});
  ch.on('broadcast',{event:'room'},({payload}:{payload:any})=>{
   setRooms(old=>[...old.filter(r=>r.code!==payload.code),{code:payload.code,name:payload.name}]);
  }).subscribe((s:string)=>{if(s==='SUBSCRIBED')announce();});
  const t=setInterval(announce,5000);
  return ()=>{clearInterval(t);void sb.removeChannel(ch);};
 },[room,publicRoom,id,name]);
 useEffect(()=>{
  if(room||!id)return;
  const sb=supabase(),ch=sb.channel('zain-arcade-lobby');
  const expires=new Map<string,number>();
  ch.on('broadcast',{event:'room'},({payload}:{payload:any})=>{
   expires.set(payload.code,Date.now());
   setRooms(old=>[...old.filter(r=>r.code!==payload.code),{code:payload.code,name:payload.name}]);
  }).subscribe();
  const t=setInterval(()=>{const stale=[...expires].filter(([,v])=>Date.now()-v>15000).map(([k])=>k);
   if(stale.length){setRooms(old=>old.filter(r=>!stale.includes(r.code)));stale.forEach(k=>expires.delete(k));}},5000);
  return ()=>{clearInterval(t);void sb.removeChannel(ch);};
 },[room,id]);
 if(!me)return <p><Localized text={"سجل الدخول للعب."} /></p>;
 if(!room)return <section className="arcade-panel"><h2><Localized text={"ارسم وخمّن عبر الإنترنت"} /></h2>
 <label><input type="checkbox" checked={advertise} onChange={e=>setAdvertise(e.target.checked)}/> <Localized text={"غرفة مفتوحة"} /></label>
 <button className="btn" onClick={()=>enter(true)}><Localized text={"إنشاء غرفة"} /></button>
 <form onSubmit={e=>{e.preventDefault();enter(false);}}><LocalizedInput className="input" value={input} onChange={e=>setInput(e.target.value)} placeholder="رمز الغرفة" maxLength={6}/><button className="btn"><Localized text={"انضمام"} /></button></form>
 <h3><Localized text={"الغرف المفتوحة"} /></h3>{rooms.length?rooms.map(r=><button className="btn ghost" key={r.code} onClick={()=>{setInput(r.code);setHost('');setRoom(r.code);setPublicRoom(false);setRound(null);roundRef.current=null;}}><Localized text={"غرفة"} /> {r.name} · {r.code}</button>):<p><Localized text={"لا توجد غرف معلنة حالياً."} /></p>}
 <p>{status}</p></section>;
 return <section className="arcade-panel"><div className="row between"><b><Localized text={"رمز الغرفة"} /> {room}</b><small>{status}</small></div>
 <p><Localized text={"اللاعبون"} /> {people.length} · {people.map(p=>p.name).join('، ')}</p>

 {host===id&&<button className="btn" disabled={people.length<2||people.length>8} onClick={start}>{round?<Localized text={"الجولة التالية"} />:'بدء الجولة'}</button>}
 {round&&<><p><Localized text={"الجولة"} /> {round.number} · {Math.max(0,Math.ceil((round.ends-now)/1000))} <Localized text={"ثانية · الرسام"} /> {people.find(p=>p.id===round.artist)?.name||'لاعب'}</p>
 {round.artist===id&&!round.winner&&<div>{word?<b><Localized text={"الكلمة"} /> {word}</b>:<button className="btn" onClick={chooseWord}><Localized text={"اختر كلمة للرسام"} /></button>}</div>}</>}
 <canvas ref={canvas} width={600} height={360} className="arcade-canvas" onPointerDown={e=>stroke(e,true)} onPointerMove={e=>stroke(e,false)}
 onPointerUp={()=>{last.current=null;}} onPointerCancel={()=>{last.current=null;}}/>
 {round?.artist===id&&<div className="row"><input type="color" value={color} onChange={e=>{setColor(e.target.value);setErase(false);}}/>
 <input type="range" min={2} max={30} value={width} onChange={e=>setWidth(+e.target.value)}/>
 <button className="btn ghost" onClick={()=>setErase(!erase)}>{erase?'فرشاة':'ممحاة'}</button>
 <button className="btn ghost" onClick={()=>{resetCanvas();send('clear',{});}}><Localized text={"مسح"} /></button></div>}
 <div className="arcade-chat">{chat.map((m,i)=><p key={i}><b>{m.name}</b> · {m.text}</p>)}</div>
 <form onSubmit={e=>{e.preventDefault();sendGuess();}}><LocalizedInput className="input" value={guess} onChange={e=>setGuess(e.target.value)} placeholder="اكتب تخمينك"/><button className="btn"><Localized text={"إرسال"} /></button></form>
 <p>{people.map(p=>p.name+' '+(scores[p.id]||0)).join(' · ')}</p>
 <button className="btn ghost" onClick={()=>{setRoom('');setHost('');setPublicRoom(false);setWord('');wordRef.current='';}}><Localized text={"مغادرة"} /></button>
 <small><Localized text={"النتائج داخل الغرفة فقط. عند مغادرة منشئ الغرفة أنشئ غرفة جديدة."} /></small>
 </section>;
}
