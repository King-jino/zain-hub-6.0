'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { StickerArt, type Sticker } from './CommunityComposer';
import { useToast } from './Toast';
export function StickerAdmin() {
  const [items,setItems]=useState<Sticker[]>([]); const toast=useToast();
  async function load() {
    const {data,error}=await supabase().from('chat_stickers').select('id,label,emoji,object_path,premium').eq('active',true).not('object_path','is',null).limit(100);
    if(error) toast.err(error.message); else setItems((data || []) as Sticker[]);
  }
  useEffect(() => { void load(); }, []); // Load when the admin panel opens.
  return <section className="card stack"><h2><Localized text={"مراجعة ملصقات الأعضاء"} /></h2>
    {!items.length && <p className="muted"><Localized text={"لا توجد ملصقات مخصصة ظاهرة."} /></p>}
    <div className="cc-sticker-grid">{items.map(s => <div key={s.id} className="card stack"><StickerArt sticker={s} /><small>{s.label}</small>
      <button className="btn sm danger" onClick={async () => { try { await rpc('admin_hide_sticker',{p_id:s.id}); await load(); } catch(e: any) { toast.err(e.message); } }}><Localized text={"إخفاء"} /></button></div>)}</div>
  </section>;
}
