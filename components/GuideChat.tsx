'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { rpc } from '@/lib/util';
import { matchGuideTopics, type CommunityHit, type GuideTopic } from '@/lib/guide-knowledge';
import { unlocks } from '@/lib/guide-unlocks';
import { earningLabels } from '@/lib/earning-labels';
import { defaultGuideContent, getGuideContent } from '@/lib/guide-content';
import { useI18n } from '@/lib/i18n';

type Reply={text:string;own?:boolean;links?:{title:string;href:string}[]};
export function GuideChat({initialIntro,onClose,level,isAdmin,onSpeak,sound,onSound}:{initialIntro:boolean;onClose:()=>void;level:number;isAdmin:boolean;onSpeak:(section:string)=>void;sound:boolean;onSound:(v:boolean)=>void}){
 const {lang,t}=useI18n();
 const router=useRouter(),path=usePathname(),[query,setQuery]=useState(''),[busy,setBusy]=useState(false);
 const [spokenSection,setSpokenSection]=useState(initialIntro?'/intro':path);
 const [messages,setMessages]=useState<Reply[]>([{text:initialIntro?defaultGuideContent('/intro',lang).explain:lang==='en'?'Hello! Tell me what you are looking for and I will help you find it.':'أهلاً! أخبرني بما تبحث عنه وسأساعدك في الوصول إليه.'}]);
 const end=useRef<HTMLDivElement>(null),active=useRef(true);
 useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
 useEffect(()=>{if(!initialIntro)return;
  void getGuideContent('/intro',lang).then(c=>{if(active.current)setMessages(m=>m.map((v,i)=>i===0?{text:c.explain+'\n'+c.examples}:v));}).catch(()=>{});
 },[initialIntro,lang]);
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[messages,busy]);
 async function explainSection(section:string){
  setSpokenSection(section);
  const content=await getGuideContent(section,lang).catch(()=>null);
  if(!active.current)return;
  setMessages(m=>[...m,{text:content?content.explain+(lang==='en'?'\nExample: ':'\nمثال: ')+content.examples:(lang==='en'?'Could not load the explanation.':'تعذر تحميل الشرح الآن.')}]);
 }
 function visit(t:GuideTopic){
  const required=unlocks[t.path]?.level;
  if(required&&!isAdmin&&level<required){
   setMessages(m=>[...m,{text:lang==='en'?`${t.title} unlocks at level ${required}.`:'يفتح قسم '+t.title+' عند المستوى '+required+'. يمكنك متابعة التقدم من الأقسام المتاحة.'}]);return;
  }
  router.push(t.path);void explainSection(t.path);
  if(t.path==='/earnings'){
   void rpc<{kind:string;unit:string;used:number;cap:number|null}[]>('earning_status_v46').then(rows=>{
    if(!active.current||!rows?.length)return;
    const names=[...new Set(rows.map(r=>earningLabels[r.kind]||r.kind))];
    setMessages(m=>[...m,{text:'الأنشطة المسجلة في حسابك حاليّاً\n'+names.map(n=>'• '+n).join('\n')}]);
   }).catch(()=>{});
  }
 }
 function visitHit(h:CommunityHit){
  const required=unlocks[h.href.split('?')[0]]?.level;
  if(required&&!isAdmin&&level<required){setMessages(m=>[...m,{text:lang==='en'?`This section unlocks at level ${required}.`:'هذا القسم يفتح عند المستوى '+required+'.'}]);return;}
  router.push(h.href);setMessages(m=>[...m,{text:lang==='en'?`We opened ${h.title}. You can view the details on the page.`:'وصلنا إلى '+h.title+'. يمكنك متابعة التفاصيل في الصفحة.'}]);
 }
 async function submit(e:React.FormEvent){
  e.preventDefault();const q=query.trim();if(!q||busy)return;
  setQuery('');setMessages(m=>[...m,{text:q,own:true}]);
  const searchTerm=q.replace(/^(?:(?:ابحث|أبحث|بحث)\s+(?:عن\s+)?|(?:search|find)\s+(?:for\s+)?)/i,'').trim();
  const topics=matchGuideTopics(searchTerm);
  const explicit=searchTerm!==q;
  const categoryName=searchTerm.replace(/^(درس|عضو|منتج|غرفة)\s+/,'').trim();
  if(topics.length&&(topics[0].path==='/earnings'||(!explicit&&categoryName===searchTerm))){visit(topics[0]);return;}
  if(q.length<2){setMessages(m=>[...m,{text:lang==='en'?'Enter at least two characters.':'اكتب كلمة من حرفين على الأقل.'}]);return;}
  setBusy(true);
  try{
   const hits=await rpc<CommunityHit[]>('community_search',{p_query:(categoryName||searchTerm).slice(0,80)});
   if(!active.current)return;
   if(!hits?.length){if(topics.length){visit(topics[0]);return;}setMessages(m=>[...m,{text:lang==='en'?'No match found. Try a member, lesson, product or a keyword such as points or chat.':'لم أجد نتيجة مطابقة. جرّب اسم عضو أو درس أو منتج أو كلمة مثل «نقاط» أو «الدردشة».'}]);return;}
   if(hits.length===1){visitHit(hits[0]);return;}
   setMessages(m=>[...m,{text:lang==='en'?'Several results found. Choose one.':'وجدت عدة نتائج. اختر ما تقصده.',links:hits.slice(0,8).map(h=>({title:h.title+' · '+h.subtitle,href:h.href}))}]);
  }catch{if(active.current)setMessages(m=>[...m,{text:lang==='en'?'Search is unavailable. Try again.':'تعذر البحث الآن. حاول مجدداً.'}]);}
  finally{if(active.current)setBusy(false);}
 }
 return <aside className="guide-chat" role="dialog" aria-label={t("محادثة المرشد")}>
  <header><span className="guide-mark"><b>Z</b><small><Localized text={"المرشد"} /></small></span><div className="grow"><b><Localized text={"محادثة المرشد"} /></b><small><Localized text={"بحث وشرح الأقسام"} /></small></div>
   <LocalizedButton className="iconbtn" onClick={onClose} aria-label="إغلاق المرشد">✕</LocalizedButton></header>
  <div className="guide-chat-messages" aria-live="polite">
   {messages.map((m,i)=><div key={i} className={'guide-chat-message '+(m.own?'own':'')}><p>{m.text}</p>
    {m.links?.map(l=><button key={l.href} className="btn sm ghost" onClick={()=>{
     const required=unlocks[l.href.split('?')[0]]?.level;
     if(required&&!isAdmin&&level<required){setMessages(old=>[...old,{text:lang==='en'?`This section unlocks at level ${required}.`:'يفتح هذا القسم عند المستوى '+required+'.'}]);return;}
     router.push(l.href);setMessages(old=>[...old,{text:lang==='en'?`We opened ${l.title}. You can view the details on the page.`:'وصلنا إلى '+l.title+'. يمكنك متابعة التفاصيل في الصفحة.'}]);
    }}>{l.title} ‹</button>)}</div>)}
   {busy&&<small><Localized text={"جارٍ البحث…"} /></small>}<div ref={end}/>
  </div>
  <div className="guide-chat-tools"><button className="btn sm" onClick={()=>void explainSection(path)}><Localized text={"اشرح هذا القسم"} /></button>
   <button className="btn sm ghost" onClick={()=>void explainSection('/intro')}><Localized text={"من أنت؟"} /></button>
   <button className="btn sm ghost" onClick={()=>void explainSection('/general')}><Localized text={"المرشد العام"} /></button>
   {path==='/arcade'&&<><button className="btn sm ghost" onClick={()=>void explainSection('/wheel')}><Localized text={"عجلة الحظ"} /></button><button className="btn sm ghost" onClick={()=>void explainSection('/boxes')}><Localized text={"صناديق الحظ"} /></button></>}
   {path==='/chat'&&<button className="btn sm ghost" onClick={()=>void explainSection('/premium')}><Localized text={"العضوية المميزة"} /></button>}
   <button className="btn sm ghost" onClick={()=>onSpeak(spokenSection)} disabled={!sound}><Localized text={"تشغيل الصوت"} /></button>
   <label><input type="checkbox" checked={sound} onChange={e=>onSound(e.target.checked)}/> <Localized text={"الصوت"} /></label></div>
  <form onSubmit={submit}><LocalizedInput className="input" placeholder="اسأل المرشد أو ابحث…" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)}/>
   <button className="btn" disabled={busy||!query.trim()}><Localized text={"إرسال"} /></button></form>
 </aside>;
}
