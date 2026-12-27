'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtNum, rpc } from '@/lib/util';
import { bubbleStyle } from '@/lib/chat-bubbles';
import { useMe } from './Me';
import { useToast } from './Toast';
type Item={code:string;name:string;price:number;active:boolean};
export function useChatPremium() {
  const [premium,setPremium]=useState(false);
  const refresh=useCallback(() => { void rpc<boolean>('chat_premium_status').then(setPremium).catch(() => setPremium(false)); },[]);
  useEffect(() => { refresh(); window.addEventListener('focus',refresh); return () => window.removeEventListener('focus',refresh); },[refresh]);
  return {premium,refresh};
}
export const discounted=(price:number,premium:boolean) => premium?Math.ceil(price*85/100):price;
export function ChatBubbleShop({admin=false}:{admin?:boolean}) {
  const {me,refresh}=useMe(); const toast=useToast(); const {premium}=useChatPremium();
  const [items,setItems]=useState<Item[]>([]), [owned,setOwned]=useState<string[]>([]), [equipped,setEquipped]=useState<string|null>(null);
  const [busy,setBusy]=useState(false), [edit,setEdit]=useState<Item|null>(null);
  const [price,setPrice]=useState(''), [active,setActive]=useState(true);
  const load=useCallback(async () => {
    if(!me?.id) return;
    const [c,o,e]=await Promise.all([supabase().from('chat_bubble_catalog').select('*').order('code'),
      supabase().from('chat_bubble_owned').select('code').eq('user_id',me.id),
      supabase().from('chat_bubble_equipped').select('code').eq('user_id',me.id).maybeSingle()]);
    if(c.error) { toast.err(c.error.message); return; }
    setItems((c.data || []) as Item[]); setOwned((o.data || []).map((x:any)=>x.code)); setEquipped(e.data?.code || null);
  },[me?.id,toast]);
  useEffect(() => { void load(); },[load]);
  async function run(name:string,args:Record<string,unknown>) {
    if(busy) return; setBusy(true);
    try { await rpc(name,args); toast.ok('تم الحفظ'); setEdit(null); await Promise.all([load(),refresh()]); }
    catch(e:any) { toast.err(e.message); } finally { setBusy(false); }
  }
  if(!admin && !premium) return <p className="muted"><Localized text={"فقاعات الدردشة متاحة لأعضاء العضوية المميزة."} /></p>;
  return <section className="stack"><h2>{admin?'أسعار فقاعات الدردشة':'متجر فقاعات الدردشة'}</h2>
    {!admin && equipped && <button className="btn ghost" disabled={busy} onClick={() => run('equip_chat_bubble',{p_code:null})}><Localized text={"إزالة الفقاعة الحالية"} /></button>}
    <div className="bubble-shop-grid">{items.filter(i => admin || i.active).map(i => <div className="card stack" key={i.code}>
      <div className="bubble-preview" style={bubbleStyle(i.code)}><Localized text={"مرحبا بك ✦"} /></div><b>{i.name}</b><span className="xp">{fmtNum(admin?i.price:discounted(i.price,premium))} ⭐</span>
      {admin ? <button className="btn sm ghost" onClick={() => { setEdit(i); setPrice(String(i.price)); setActive(i.active); }}><Localized text={"تعديل السعر"} /></button> :
        owned.includes(i.code) ? <button className="btn sm" disabled={busy || equipped===i.code} onClick={() => run('equip_chat_bubble',{p_code:i.code})}>{equipped===i.code?<Localized text={"مفعلة"} />:<Localized text={"تفعيل"} />}</button> :
        <button className="btn sm" disabled={busy || (me?.xp_balance || 0)<discounted(i.price,premium)} onClick={() => { if(window.confirm('فتح الفقاعة مقابل '+discounted(i.price,premium)+' نقطة؟')) void run('buy_chat_bubble',{p_code:i.code,p_price:i.price}); }}><Localized text={"فتح"} /></button>}
    </div>)}</div>
    {edit && <div className="card stack"><b>{edit.name}</b><input className="input" type="number" min={0} max={100000000} value={price} onChange={e => setPrice(e.target.value)} />
      <label><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> <Localized text={"متاحة"} /></label>
      <button className="btn" disabled={busy || price==='' || !Number.isSafeInteger(Number(price)) || Number(price)<0 || Number(price)>100000000}
        onClick={() => run('admin_price_chat_bubble',{p_code:edit.code,p_price:Number(price),p_active:active})}><Localized text={"حفظ"} /></button>
      <button className="btn ghost" onClick={() => setEdit(null)}><Localized text={"إلغاء"} /></button></div>}
  </section>;
}
