'use client';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/util';
import { Empty, Skeletons } from '@/components/Ui';
import { PushButton } from '@/components/Push';
import { useMe } from '@/components/Me';

type Notice={id:number;kind:string;title:string;body:string|null;link:string|null;read:boolean;created_at:string};
const icons:Record<string,string>={xp:'⭐',task:'📚',purchase:'🛍️',level:'🚀',achievement:'🏅',chat_mention:'📣',cinema_live:'🎬'};
function academic(n:Notice){return !!n.link && /^\/(admin\/)?academy(?:[/?#]|$)/.test(n.link);}
export default function Page(){
 const {me}=useMe();
 const [items,setItems]=useState<Notice[]|null>(null),[tab,setTab]=useState<'general'|'academy'>('general');
 const seen=useRef(new Set<number>());
 const load=useCallback(async()=>{
  if(!me?.id)return;
  const {data}=await supabase().from('notifications').select('*').eq('user_id',me.id).order('created_at',{ascending:false}).limit(200);
  setItems(data||[]);
 },[me?.id]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!me?.id)return;
  const sb=supabase(),id=me.id;
  const ch=sb.channel('notification-view-'+id).on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'user_id=eq.'+id},()=>void load()).subscribe();
  return ()=>{
   const ids=[...seen.current];seen.current.clear();
   if(ids.length)void sb.from('notifications').update({read:true}).eq('user_id',id).in('id',ids).then(()=>window.dispatchEvent(new Event('notifications-read')));
   void sb.removeChannel(ch);
  };
 },[me?.id,load]);
 const visible=items?.filter(n=>academic(n)===(tab==='academy'));
 useEffect(()=>{visible?.forEach(n=>seen.current.add(n.id));},[visible]);
 async function readAll(){
  if(!me?.id)return;
  await supabase().from('notifications').update({read:true}).eq('user_id',me.id).eq('read',false);
  window.dispatchEvent(new Event('notifications-read'));await load();
 }
 return <><div className="page-heading row between"><div><h1><Localized text={"الإشعارات"} /></h1><p className="muted"><Localized text={"تُعلّم الإشعارات المعروضة كمقروءة عند مغادرة الصفحة."} /></p></div>
 <button className="btn sm ghost" onClick={()=>void readAll()}><Localized text={"تعليم الكل كمقروء"} /></button></div>
 <PushButton/>
 <div className="leader-tabs">{(['general','academy'] as const).map(t=><button key={t} className={tab===t?'selected':''} onClick={()=>setTab(t)}>{t==='general'?'العامة':<Localized text={"الأكاديمية"} />} {items?.filter(n=>!n.read && academic(n)===(t==='academy')).length||''}</button>)}</div>
 {!items?<Skeletons/>:!visible?.length?<Empty icon="🔕" title="لا توجد إشعارات"/>:visible.map(n=>
 <Link key={n.id} href={n.link||'/'} className="list-row" style={{opacity:n.read?.65:1,borderColor:n.read?undefined:'var(--primary)'}}>
 <span>{icons[n.kind]||'🔔'}</span><div className="grow"><b>{n.title}</b><p className="muted">{n.body}</p></div><small>{fmtDate(n.created_at)}</small></Link>)}
 </>;
}
