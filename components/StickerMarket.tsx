'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
import { StickerArt, type Sticker } from './StickerArt';
import { useChatPremium } from './ChatBubbleShop';

type Listing={id:string;title:string;price:number;seller_id:string;seller:string;bought:boolean;items:Sticker[];stock_total:number;remaining:number};
export function StickerMarket() {
  const {me,refresh}=useMe(), {premium}=useChatPremium(), toast=useToast();
  const [list,setList]=useState<Listing[]>([]), [own,setOwn]=useState<Sticker[]>([]);
  const [selling,setSelling]=useState(false), [selected,setSelected]=useState<string[]>([]);
  const [title,setTitle]=useState(''), [price,setPrice]=useState(''), [stock,setStock]=useState('1'), [buy,setBuy]=useState<Listing|null>(null), [busy,setBusy]=useState(false);
  const [intent,setIntent]=useState<'buy'|'sell'>('buy'),opened=useRef(false);
  const [filter,setFilter]=useState<'all'|'single'|'pack'>('all');
  useEffect(()=>{if(new URLSearchParams(window.location.search).get('mode')==='sell')setIntent('sell');},[]);
  useEffect(()=>{if(intent==='sell' && premium && !opened.current){opened.current=true;setSelling(true);}},[intent,premium]);
  const load=useCallback(async()=>{
    try {setList(await rpc<Listing[]>('sticker_market'));
      if(me?.id && premium) setOwn((await rpc<Sticker[]>('my_created_stickers')).filter(s=>!s.listed && !!s.object_path));
    }catch(e:any){toast.err(e.message);}
  },[me?.id,premium,toast]);
  useEffect(()=>{if(me)void load();},[load,me?.id]);
  async function publish() {
    const p=Number(price);
    const n=Number(stock);
    if(!Number.isSafeInteger(p)||p<1||p>1000000||!Number.isInteger(n)||n<1||n>99||!(selected.length===1||(selected.length>=5 && selected.length<=15))||!title.trim())return;
    setBusy(true);
    try {await rpc('list_sticker_pack_v71',{p_title:title,p_price:p,p_ids:selected,p_stock:n});setSelling(false);setSelected([]);setTitle('');setPrice('');setStock('1');await load();toast.ok('تم عرض الملصقات للبيع');}
    catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }
  async function purchase() {
    if(!buy)return;setBusy(true);
    try {await rpc('buy_sticker_pack',{p_id:buy.id,p_price:buy.price});setBuy(null);await Promise.all([load(),refresh()]);toast.ok('تم شراء الملصقات');}
    catch(e:any){toast.err(e.message);}finally{setBusy(false);}
  }
  return <section id="sticker-market" className="card stack sticker-market"><div className="row between"><h2><Localized text={"متجر الملصقات"} /></h2>
    {premium && <button className="btn ghost" onClick={()=>setSelling(true)}><Localized text={"عرض للبيع"} /></button>}</div>
    {intent==='sell' && !premium && <p className="muted"><Localized text={"بيع الملصقات متاح لأصحاب العضوية المميزة."} /></p>}
    <div className="sticker-pack-tabs">{([['all','الكل'],['single','ملصقات فردية'],['pack','حزم']] as const).map(([v,l])=>
      <button key={v} className={filter===v?'active':''} onClick={()=>setFilter(v)}>{l}</button>)}</div>
    {!list.length && <p className="muted"><Localized text={"لا توجد حزم معروضة بعد. أنشئ ملصقاً من الشات أولاً."} /></p>}
    <div className="sticker-market-grid">{list.filter(l=>filter==='all'||(filter==='single'?l.items.length===1:l.items.length>1)).map(l=><button className="sticker-listing" key={l.id} onClick={()=>setBuy(l)}>
      <div className="sticker-thumbs">{l.items.slice(0,5).map(s=><StickerArt key={s.id} sticker={s}/>)}</div>
      <b>{l.title}</b><small>من {l.seller} · {l.price} ⭐</small><small><Localized text={"النسخ المتبقية"} /> {l.remaining} / {l.stock_total}</small></button>)}</div>
    {selling && <Modal title="بيع ملصق أو حزمة" onClose={()=>setSelling(false)}>
      <p className="muted"><Localized text={"اختر ملصقاً واحداً أو حزمة من 5 إلى 15. الملصق المعروض لا يمكن عرضه مجدداً."} /></p>
      <LocalizedInput className="input" placeholder="اسم العرض" maxLength={60} value={title} onChange={e=>setTitle(e.target.value)}/>
      <LocalizedInput className="input" type="number" min={1} max={1000000} placeholder="السعر بالنقاط" value={price} onChange={e=>setPrice(e.target.value)}/>
      <label className="f"><span><Localized text={"عدد النسخ · 1 إلى 99"} /></span><input className="input" type="number" min={1} max={99} value={stock} onChange={e=>setStock(e.target.value)}/></label>
      <div className="cc-sticker-grid">{own.map(s=><button key={s.id} className={selected.includes(s.id)?'selected':''}
        onClick={()=>setSelected(a=>a.includes(s.id)?a.filter(x=>x!==s.id):[...a,s.id].slice(0,15))}><StickerArt sticker={s}/><small>{s.label}</small></button>)}</div>
      <button className="btn" disabled={busy || !title.trim() || !(selected.length===1 || selected.length>=5)} onClick={()=>void publish()}>نشر · {selected.length} <Localized text={"محدد"} /></button>
    </Modal>}
    {buy && <Modal title={buy.title} onClose={()=>setBuy(null)}>
      <div className="sticker-thumbs">{buy.items.map(s=><StickerArt key={s.id} sticker={s}/>)}</div>
      <p><Localized text={"السعر"} /> {buy.price} <Localized text={"نقطة · البائع"} /> {buy.seller} <Localized text={"· المتبقي"} /> {buy.remaining}</p>
      <button className="btn" disabled={busy || !buy.remaining || buy.bought || buy.seller_id===me?.id || (me?.xp_balance||0)<buy.price} onClick={()=>void purchase()}>
        {buy.bought?'تم الشراء':!buy.remaining?'نفدت النسخ':buy.seller_id===me?.id?'عرضك':<Localized text={"تأكيد الشراء"} />}</button>
    </Modal>}
  </section>;
}
