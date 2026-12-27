'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { useMe } from './Me';

type Character={name:string;aliases:string[];difficulty:string;hints:string[];shape:number};
const characters:Character[]=[
 {name:'لوفي',aliases:['لوفي','مونكي دي لوفي','luffy','monkey d luffy'],difficulty:'سهل',hints:['من عالم القراصنة','يرتدي قبعة من القش','يحلم بأن يصبح ملك القراصنة'],shape:0},
 {name:'ناروتو',aliases:['ناروتو','ناروتو اوزوماكي','naruto','naruto uzumaki'],difficulty:'سهل',hints:['نينجا من قرية الورق','يرتدي عصابة رأس','يحلم بأن يصبح الهوكاجي'],shape:1},
 {name:'غوكو',aliases:['غوكو','جوكو','سون غوكو','goku','son goku'],difficulty:'متوسط',hints:['مقاتل من السايان','يستخدم كاميهاميها','شعره مدبب ويبحث عن خصوم أقوياء'],shape:2},
 {name:'سايتاما',aliases:['سايتاما','سايتاما','saitama'],difficulty:'متوسط',hints:['بطل من مدينة Z','أصلع ويرتدي عباءة','يهزم خصومه بلكمة واحدة'],shape:3},
 {name:'ليفاي',aliases:['ليفاي','ليفاي اكرمان','levi','levi ackerman'],difficulty:'صعب',hints:['من هجوم العمالقة','قائد في فيلق الاستطلاع','معروف بمهارته في القتال ونظافته'],shape:4},
 {name:'إدوارد إلريك',aliases:['ادوارد','إدوارد إلريك','ادوارد الريك','edward','edward elric'],difficulty:'صعب',hints:['خيميائي من فول ميتال ألكيميست','له ذراع آلية','يسافر مع أخيه ألفونس'],shape:5},
];
const hair=[
 'M64 72 Q58 24 92 28 Q130 24 136 72 Z',
 'M60 70 L54 43 72 49 76 24 91 39 106 20 118 41 140 35 133 73 Z',
 'M58 75 L48 49 69 52 66 24 87 39 98 13 111 37 136 20 130 48 151 44 137 78 Z',
 'M65 76 Q61 31 100 30 Q139 31 135 76 Z',
 'M61 77 Q52 38 82 33 Q126 18 138 54 L134 78 121 53 96 63 72 52 Z',
 'M62 74 Q53 28 98 27 Q142 24 137 76 L125 60 113 70 90 51 72 68 Z'
];
function Silhouette({shape}:{shape:number}){
 return <svg viewBox="0 0 200 210" role="img" aria-label="صورة ظلية للشخصية" className="arcade-silhouette">
 <g fill="#101529"><path d="M23 204 Q24 157 72 145 L83 131 H117 L128 145 Q176 157 177 204 Z"/>
 <path d="M66 67 Q64 121 100 137 Q136 121 134 67 Z"/><path d={hair[shape]}/>
 {shape===0&&<path d="M44 69 Q99 54 156 69 L155 78 Q100 68 44 79 Z"/>}
 {shape===5&&<path d="M66 65 Q42 115 62 165 L77 158 76 82 Z"/>}</g>
 </svg>;
}
export function AnimeQuiz(){
 const {me}=useMe();
 const [difficulty,setDifficulty]=useState('الكل'),[index,setIndex]=useState(0),[hint,setHint]=useState(0);
 const [answer,setAnswer]=useState(''),[feedback,setFeedback]=useState(''),[correct,setCorrect]=useState(false);
 const [score,setScore]=useState(0),[best,setBest]=useState(0),[order,setOrder]=useState<number[]>([]);
 useEffect(()=>{try{setBest(Number(localStorage.getItem('zain-quiz-best-'+(me?.id||'guest'))||0));}catch{}},[me?.id]);
 function start(d:string){
 const ids=characters.map((c,i)=>({c,i})).filter(x=>d==='الكل'||x.c.difficulty===d).map(x=>x.i);
 for(let i=ids.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
 setOrder(ids);setDifficulty(d);setIndex(0);setHint(0);setScore(0);setAnswer('');setFeedback('');setCorrect(false);
 }
 useEffect(()=>{if(!order.length)start('الكل');},[order.length]);
 const c=characters[order[index]];
 function check(){
 if(!c||correct||!answer.trim())return;
 const norm=(s:string)=>s.trim().toLowerCase().replace(/[أإآ]/g,'ا');
 if(c.aliases.some(a=>norm(a)===norm(answer))){
 const total=score+Math.max(1,5-hint);setScore(total);setCorrect(true);setFeedback('إجابة صحيحة! +'+Math.max(1,5-hint)+' في نتيجة الجولة');
 if(total>best){setBest(total);try{localStorage.setItem('zain-quiz-best-'+(me?.id||'guest'),String(total));}catch{}}
 }else setFeedback('حاول مرة أخرى');
 }
 function next(){if(index+1>=order.length){setIndex(order.length);setFeedback('اكتملت الجولة');}else{setIndex(index+1);setFeedback('');}setHint(0);setAnswer('');setCorrect(false);}
 return <main className="arcade-page">
 <header><small>ZAIN ARCADE</small><h1><Localized text={"قسم الترفيه"} /></h1><p><Localized text={"من هذه الشخصية؟ تحدي تخمين شخصيات الأنمي"} /></p></header>
 <section className="arcade-panel">
 <div className="arcade-stats"><span><Localized text={"النتيجة"} /> {score}</span><span><Localized text={"أفضل نتيجة محلية"} /> {best}</span></div>
 <label><Localized text={"الصعوبة"} /> <select className="input" value={difficulty} onChange={e=>start(e.target.value)}>{['الكل','سهل','متوسط','صعب'].map(d=><option key={d}>{d}</option>)}</select></label>
 {c?<><Silhouette shape={c.shape}/><p><Localized text={"السؤال"} /> {index+1} من {order.length} · {c.difficulty}</p>
 <form onSubmit={e=>{e.preventDefault();check();}}><LocalizedInput className="input" placeholder="اسم الشخصية" value={answer} disabled={correct} onChange={e=>setAnswer(e.target.value)}/>
 <button className="btn" disabled={correct||!answer.trim()}><Localized text={"تحقق"} /></button></form>
 <button className="btn ghost" disabled={hint>=c.hints.length||correct} onClick={()=>setHint(h=>h+1)}><Localized text={"إظهار تلميح"} /></button>
 {c.hints.slice(0,hint).map(h=><p key={h}>💡 {h}</p>)}
 <p role="status">{feedback}</p>{correct&&<button className="btn" onClick={next}><Localized text={"التالي"} /></button>}</>:<><p><Localized text={"اكتملت الجولة ·"} /> {score}</p><button className="btn" onClick={()=>start(difficulty)}><Localized text={"إعادة اللعب"} /></button></>}
 </section><small><Localized text={"النتيجة محفوظة على هذا الجهاز. هذه النسخة لا تمنح نقاط رصيد الموقع."} /></small>
 </main>;
}
