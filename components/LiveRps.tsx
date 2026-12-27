'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import type { RealtimeChannel } from '@supabase/supabase-js';
const options=['حجر','ورقة','مقص'];
type Player={id:string;name:string};
export function LiveRps(){
 const {me}=useMe();
 const [room,setRoom]=useState(''),[entry,setEntry]=useState(''),[players,setPlayers]=useState<Player[]>([]);
 const [round,setRound]=useState(1),[choice,setChoice]=useState<number|null>(null),[ready,setReady]=useState<string[]>([]);
 const [reveals,setReveals]=useState<Record<string,number>>({}),[wins,setWins]=useState<Record<string,number>>({});
 const [status,setStatus]=useState('');
 const ch=useRef<RealtimeChannel|null>(null),pick=useRef<number|null>(null),readyRef=useRef<string[]>([]),roundRef=useRef(1);
 const winsRef=useRef<Record<string,number>>({});winsRef.current=wins;
 const id=me?.id||'',name=me?.display_name||me?.username||'';
 function send(event:string,payload:object){void ch.current?.send({type:'broadcast',event,payload});}
 useEffect(()=>{
  if(!room||!id)return;
  const sb=supabase(),channel=sb.channel('zain-rps-'+room,{config:{presence:{key:id}}});ch.current=channel;
  channel.on('presence',{event:'sync'},()=>{
   const s=channel.presenceState() as Record<string,Player[]>;
   setPlayers([...new Map(Object.values(s).flat().filter(p=>p.id).map(p=>[p.id,p])).values()].sort((a,b)=>a.id.localeCompare(b.id)));
  }).on('broadcast',{event:'ready'},({payload}:{payload:any})=>{
   if(payload.round!==roundRef.current)return;
   const next=[...new Set([...readyRef.current,payload.id as string])];readyRef.current=next;setReady(next);
   if(next.length>=2&&pick.current!==null){setReveals(old=>({...old,[id]:pick.current!}));send('reveal',{id,choice:pick.current,round:roundRef.current});}
  }).on('broadcast',{event:'reveal'},({payload}:{payload:any})=>{
   if(payload.round===roundRef.current)setReveals(old=>({...old,[payload.id]:payload.choice}));
  }).on('broadcast',{event:'next'},({payload}:{payload:any})=>{
   if(payload.round!==roundRef.current+1)return;
   roundRef.current=payload.round;setRound(payload.round);pick.current=null;setChoice(null);
   readyRef.current=[];setReady([]);setReveals({});
  }).on('broadcast',{event:'sync'},({payload}:{payload:any})=>{
   if(payload.to!==id)return;
   roundRef.current=payload.round;setRound(payload.round);setWins(payload.wins||{});
  }).on('broadcast',{event:'hello'},({payload}:{payload:any})=>{
   if(payload.id!==id)send('sync',{to:payload.id,round:roundRef.current,wins:winsRef.current});
  }).subscribe((s:string)=>{
   setStatus(s==='SUBSCRIBED'?'متصل':'جارٍ الاتصال…');
   if(s==='SUBSCRIBED'){void channel.track({id,name});send('hello',{id});}
  });
  return ()=>{ch.current=null;void sb.removeChannel(channel);};
 },[room,id,name]);
 const shown=Object.keys(reveals).length>=2;
 const pair=players.slice(0,2);
 const a=pair[0]?.id,b=pair[1]?.id;
 const winner=shown&&a&&b&&reveals[a]!=null&&reveals[b]!=null?
  reveals[a]===reveals[b]?null:(reveals[a]-reveals[b]+3)%3===1?a:b:undefined;
 const scored=useRef(0);
 useEffect(()=>{
  if(winner===undefined||scored.current===round)return;
  scored.current=round;if(winner)setWins(old=>({...old,[winner]:(old[winner]||0)+1}));
 },[winner,round]);
 function choose(n:number){
  if(pick.current!==null||pair.length!==2)return;
  pick.current=n;setChoice(n);readyRef.current=[...new Set([...readyRef.current,id])];setReady(readyRef.current);
  send('ready',{id,round});if(readyRef.current.length>=2){setReveals(old=>({...old,[id]:n}));send('reveal',{id,choice:n,round});}
 }
 function next(){
  const n=round+1;send('next',{round:n});roundRef.current=n;setRound(n);pick.current=null;setChoice(null);
  readyRef.current=[];setReady([]);setReveals({});
 }
 function create(){const c=Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');setRoom(c);}
 if(!me)return <p><Localized text={"سجل الدخول للعب."} /></p>;
 if(!room)return <section className="arcade-panel"><h2><Localized text={"حجر ورقة مقص عبر الإنترنت"} /></h2>
 <button className="btn" onClick={create}><Localized text={"إنشاء مواجهة"} /></button>
 <form onSubmit={e=>{e.preventDefault();if(/^[A-Z2-9]{6}$/.test(entry.trim().toUpperCase()))setRoom(entry.trim().toUpperCase());}}>
 <LocalizedInput className="input" value={entry} maxLength={6} onChange={e=>setEntry(e.target.value)} placeholder="رمز المواجهة"/><button className="btn"><Localized text={"انضمام"} /></button></form></section>;
 return <section className="arcade-panel"><b><Localized text={"رمز المواجهة"} /> {room}</b><small>{status}</small>
 <p>{pair.map(p=>p.name+' '+(wins[p.id]||0)).join(' · ')}</p><p><Localized text={"الجولة"} /> {round} <Localized text={"· جاهزون"} /> {ready.length}</p>
 {pair.length<2?<p><Localized text={"بانتظار اللاعب الثاني. أرسل له الرمز."} /></p>:
 Object.values(wins).some(n=>n>=2)?<><h3><Localized text={"انتهت المواجهة"} /></h3><button className="btn" onClick={()=>{setRoom('');setWins({});setPlayers([]);setRound(1);roundRef.current=1;scored.current=0;setChoice(null);pick.current=null;setReveals({});setReady([]);readyRef.current=[];}}><Localized text={"مواجهة جديدة"} /></button></>:
 shown?<><p>{pair.map(p=>p.name+' · '+options[reveals[p.id]]).join(' مقابل ')}</p><b>{winner?('فاز '+pair.find(p=>p.id===winner)?.name):'تعادل'}</b>
 <button className="btn" onClick={next}><Localized text={"الجولة التالية"} /></button></>:
 <div className="row">{options.map((o,i)=><button className="btn" key={o} disabled={choice!==null} onClick={()=>choose(i)}>{o}</button>)}</div>}
 <button className="btn ghost" onClick={()=>{setRoom('');setPlayers([]);setWins({});setRound(1);roundRef.current=1;scored.current=0;setChoice(null);pick.current=null;setReveals({});setReady([]);readyRef.current=[];}}><Localized text={"مغادرة"} /></button>
 </section>;
}
