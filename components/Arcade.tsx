'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { AnimeQuiz } from './AnimeQuiz';
import { LiveDraw } from './LiveDraw';
import { LiveRps } from './LiveRps';

type Game='anime'|'rps'|'draw'|'mystery';
const games:{id:Game;name:string;icon:string;desc:string}[]=[
 {id:'anime',name:'من هذه الشخصية؟',icon:'🌟',desc:'خمن شخصية الأنمي'},
 {id:'rps',name:'حجر ورقة مقص',icon:'✊',desc:'مواجهة عبر الإنترنت'},
 {id:'draw',name:'ارسم وخمّن',icon:'🎨',desc:'ارسم ومرر الجهاز للتخمين'},
 {id:'mystery',name:'من القاتل؟',icon:'🔎',desc:'أدوار سرية وتصويت محلي'}
];
const choices=['حجر','ورقة','مقص'];
function Rps(){
 const [turn,setTurn]=useState(0),[first,setFirst]=useState(-1),[wins,setWins]=useState([0,0]),[result,setResult]=useState('');
 function pick(n:number){
  if(turn===0){setFirst(n);setTurn(1);return;}
  if(turn!==1)return;
  const winner=first===n?-1:(first-n+3)%3===1?0:1;
  const next=[...wins];if(winner>=0)next[winner]++;
  setWins(next);setResult(choices[first]+' مقابل '+choices[n]+' · '+(winner<0?'تعادل':winner===0?'فاز اللاعب الأول':'فاز اللاعب الثاني'));setTurn(2);
 }
 return <section className="arcade-panel"><h2><Localized text={"حجر ورقة مقص"} /></h2><p><Localized text={"مرر الجهاز للاعب التالي دون إظهار الاختيار."} /></p>
 <p><Localized text={"الأول"} /> {wins[0]} <Localized text={"· الثاني"} /> {wins[1]}</p>
 {wins.some(w=>w>=2)?<><h3>فاز اللاعب {wins[0]>=2?<Localized text={"الأول"} />:'الثاني'} بالمواجهة</h3><button className="btn" onClick={()=>{setWins([0,0]);setTurn(0);setResult('');}}><Localized text={"إعادة اللعب"} /></button></>:
 turn===2?<><p role="status">{result}</p><button className="btn" onClick={()=>{setTurn(0);setResult('');}}><Localized text={"الجولة التالية"} /></button></>:
 <><b><Localized text={"دور اللاعب"} /> {turn===0?<Localized text={"الأول"} />:'الثاني'}</b><div className="row">{choices.map((v,i)=><button className="btn" key={v} onClick={()=>pick(i)}>{v}</button>)}</div></>}
 </section>;
}
const words=['قمر','قطة','كتاب','شجرة','سيارة','بحر','ساعة','منزل','نجمة','قلم','جبل','زهرة'];
function Draw(){
 const canvas=useRef<HTMLCanvasElement>(null),drawing=useRef(false);
 const [color,setColor]=useState('#24335b'),[size,setSize]=useState(5),[erase,setErase]=useState(false);
 const [round,setRound]=useState(0),[show,setShow]=useState(false),[answer,setAnswer]=useState(''),[status,setStatus]=useState('');
 const word=words[round%words.length];
 function clear(){const c=canvas.current; if(c)c.getContext('2d')?.clearRect(0,0,c.width,c.height);}
 function point(e:React.PointerEvent<HTMLCanvasElement>){
  const r=e.currentTarget.getBoundingClientRect();return [(e.clientX-r.left)*600/r.width,(e.clientY-r.top)*360/r.height];
 }
 function move(e:React.PointerEvent<HTMLCanvasElement>,begin=false){
  const ctx=canvas.current?.getContext('2d');if(!ctx||!drawing.current)return;
  const [x,y]=point(e);ctx.lineWidth=size;ctx.lineCap='round';ctx.strokeStyle=color;
  ctx.globalCompositeOperation=erase?'destination-out':'source-over';
  if(begin){ctx.beginPath();ctx.moveTo(x,y);}else{ctx.lineTo(x,y);ctx.stroke();}
 }
 return <section className="arcade-panel"><h2><Localized text={"ارسم وخمّن"} /></h2><p><Localized text={"الجولة"} /> {round+1} <Localized text={"· يرسم لاعب ويخمن الآخر."} /></p>
 <button className="btn ghost" onClick={()=>setShow(!show)}>{show?'إخفاء الكلمة':'إظهار الكلمة للرسام'}</button>
 {show&&<b>{word}</b>}
 <canvas ref={canvas} width={600} height={360} className="arcade-canvas" onPointerDown={e=>{drawing.current=true;e.currentTarget.setPointerCapture(e.pointerId);move(e,true);}}
 onPointerMove={e=>move(e)} onPointerUp={()=>{drawing.current=false;}} onPointerCancel={()=>{drawing.current=false;}}/>
 <div className="row"><LocalizedInput type="color" value={color} onChange={e=>{setColor(e.target.value);setErase(false);}} aria-label="لون الفرشاة"/>
 <LocalizedInput type="range" min={2} max={30} value={size} onChange={e=>setSize(+e.target.value)} aria-label="حجم الفرشاة"/>
 <button className="btn ghost" onClick={()=>setErase(!erase)}>{erase?'الفرشاة':'الممحاة'}</button>
 <button className="btn ghost" onClick={clear}><Localized text={"مسح"} /></button></div>
 <form onSubmit={e=>{e.preventDefault();setStatus(answer.trim()===word?'تخمين صحيح!':'حاول مجدداً');}}><LocalizedInput className="input" value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="التخمين"/><button className="btn"><Localized text={"تحقق"} /></button></form>
 <p role="status">{status}</p><button className="btn" onClick={()=>{setRound(round+1);setShow(false);setAnswer('');setStatus('');clear();}}><Localized text={"جولة جديدة"} /></button>
 </section>;
}
function Mystery(){
 const [count,setCount]=useState(4),[phase,setPhase]=useState<'setup'|'roles'|'talk'|'vote'|'end'>('setup');
 const [killer,setKiller]=useState(0),[player,setPlayer]=useState(0),[reveal,setReveal]=useState(false);
 const [votes,setVotes]=useState<number[]>([]),[seconds,setSeconds]=useState(90),[outcome,setOutcome]=useState('');
 useEffect(()=>{if(phase!=='talk')return;const t=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);return ()=>clearInterval(t);},[phase]);
 useEffect(()=>{if(phase==='talk'&&seconds===0){setPhase('vote');setPlayer(0);}},[phase,seconds]);
 function start(){setKiller(Math.floor(Math.random()*count));setPlayer(0);setReveal(false);setVotes([]);setSeconds(90);setPhase('roles');}
 function vote(n:number){
  if(n===player)return;
  const v=[...votes,n];setVotes(v);
  if(player+1<count){setPlayer(player+1);setReveal(false);return;}
  const tally=Array.from({length:count},(_,i)=>v.filter(x=>x===i).length);
  const max=Math.max(...tally),top=tally.map((x,i)=>x===max?i:-1).filter(x=>x>=0);
  setOutcome(top.length===1&&top[0]===killer?'فاز المحققون':'فاز القاتل');setPhase('end');
 }
 return <section className="arcade-panel"><h2><Localized text={"من القاتل؟"} /></h2>
 {phase==='setup'?<><label><Localized text={"عدد اللاعبين"} /> <select className="input" value={count} onChange={e=>setCount(+e.target.value)}>{Array.from({length:8},(_,i)=><option key={i}>{i+3}</option>)}</select></label><button className="btn" onClick={start}><Localized text={"ابدأ"} /></button></>:
 phase==='roles'?<><b><Localized text={"مرر الجهاز للاعب"} /> {player+1}</b><button className="btn ghost" onClick={()=>setReveal(!reveal)}>{reveal?'إخفاء الدور':'اكشف دوري'}</button>
 {reveal&&<><h3>{player===killer?'القاتل':'محقق'}</h3><button className="btn" onClick={()=>{setReveal(false);if(player+1<count)setPlayer(player+1);else{setPhase('talk');setPlayer(0);}}}><Localized text={"إخفاء والمتابعة"} /></button></>}</>:
 phase==='talk'?<><h3><Localized text={"وقت النقاش"} /> {seconds} <Localized text={"ثانية"} /></h3><p><Localized text={"ناقشوا هوية القاتل ثم مرروا الجهاز للتصويت."} /></p><button className="btn" onClick={()=>{setPhase('vote');setPlayer(0);}}><Localized text={"بدء التصويت"} /></button></>:
 phase==='vote'?<><h3><Localized text={"تصويت اللاعب"} /> {player+1}</h3><p><Localized text={"اختر مشتبهاً به."} /></p><div className="row">{Array.from({length:count},(_,i)=><button key={i} className="btn ghost" disabled={i===player} onClick={()=>vote(i)}><Localized text={"اللاعب"} /> {i+1}</button>)}</div></>:
 <><h3>{outcome}</h3><p><Localized text={"القاتل كان اللاعب"} /> {killer+1}</p><button className="btn" onClick={start}><Localized text={"إعادة اللعب"} /></button></>}
 </section>;
}
export function Arcade(){
 const [game,setGame]=useState<Game|null>(null);
 return <main className="arcade-page"><header><small>ZAIN ARCADE</small><h1><Localized text={"قسم الترفيه"} /></h1><p><Localized text={"ألعاب المجتمع والتخمين والمواجهات"} /></p></header>
 {game?<><button className="btn ghost" onClick={()=>setGame(null)}><Localized text={"العودة للألعاب"} /></button>
 {game==='anime'?<AnimeQuiz/>:game==='rps'?<LiveRps/>:game==='draw'?<LiveDraw/>:<Mystery/>}</>:
 <div className="arcade-cards">{games.map(g=><button key={g.id} className="arcade-panel" onClick={()=>setGame(g.id)}><span>{g.icon}</span><b><Localized text={g.name}/></b><small><Localized text={g.desc}/></small></button>)}</div>}
 <small><Localized text={"النتائج داخل اللعبة ولا يتم صرف نقاط الموقع."} /></small></main>;
}
