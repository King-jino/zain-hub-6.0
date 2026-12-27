'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';
import { Modal } from './Ui';
import { StickerArt, type Sticker } from './StickerArt';

type Pack={id:string;name:string;items:Sticker[]};
export function StickerPackPanel({send,busy,onCreate}:{send:(id:string)=>Promise<void>;busy:boolean;onCreate:()=>void}) {
  const toast=useToast(),[packs,setPacks]=useState<Pack[]>([]),[active,setActive]=useState('all');
  const [loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  const [editing,setEditing]=useState(false),[id,setId]=useState<string|null>(null);
  const [name,setName]=useState(''),[selected,setSelected]=useState<string[]>([]),[saving,setSaving]=useState(false);
  const load=useCallback(async()=>{
    setLoading(true);setFailed(false);
    try {const rows=await rpc<Pack[]>('my_sticker_collections');setPacks(rows);setActive(a=>rows.some(p=>p.id===a)?a:'all');}
    catch(e:any){setFailed(true);toast.err(e.message);}finally{setLoading(false);}
  },[toast]);
  useEffect(()=>{void load();},[load]);
  const current=packs.find(p=>p.id===active),all=packs.find(p=>p.id==='all')?.items || [];
  function edit(p?:Pack) {
    setId(p?.id.startsWith('personal:')?p.id.slice(9):null);setName(p?.name || '');
    setSelected(p?.items.map(s=>s.id) || []);setEditing(true);
  }
  async function save() {
    if(!name.trim() || !selected.length)return;setSaving(true);
    try {const pid=await rpc<string>('save_personal_sticker_pack',{p_id:id,p_name:name,p_ids:selected});
      setActive('personal:'+pid);setEditing(false);await load();toast.ok('تم حفظ الحزمة');}
    catch(e:any){toast.err(e.message);}finally{setSaving(false);}
  }
  async function remove() {
    if(!id)return;setSaving(true);
    try {await rpc('delete_personal_sticker_pack',{p_id:id});setEditing(false);setActive('all');await load();}
    catch(e:any){toast.err(e.message);}finally{setSaving(false);}
  }
  return <div className="sticker-picker">
    <div className="sticker-picker-actions">
      <Link href="/store?section=stickers&mode=buy" className="btn sm ghost"><Localized text={"شراء ملصقات"} /></Link>
      <Link href="/store?section=stickers&mode=sell" className="btn sm ghost"><Localized text={"بيع ملصقات"} /></Link>
      <button className="btn sm ghost" onClick={onCreate}><Localized text={"＋ صنع ملصق"} /></button>
    </div>
    <div className="sticker-pack-tabs" role="tablist" aria-label="حزم الملصقات">
      {packs.map(p=><button key={p.id} role="tab" aria-selected={active===p.id} className={active===p.id?'active':''}
        onClick={()=>setActive(p.id)}>{p.name} <small>{p.items.length}</small></button>)}
    </div>
    <div className="sticker-picker-grid">
      {loading?<p className="muted"><Localized text={"جارٍ التحميل…"} /></p>:failed?<button className="btn sm ghost" onClick={()=>void load()}><Localized text={"إعادة المحاولة"} /></button>:
        current?.items.length?current.items.map(s=><button key={s.id} title={s.locked?'اشترِ الملصق لاستخدامه':s.label}
          aria-label={s.locked?'ملصق مقفل '+s.label:'إرسال '+s.label} disabled={busy || s.locked}
          className={s.locked?'sticker-locked':''} onClick={()=>void send(s.id).catch(()=>{})}>
          <StickerArt sticker={s}/>{s.locked && <span className="sticker-lock" aria-hidden>🔒</span>}</button>):<p className="muted"><Localized text={"لا توجد ملصقات في هذه الحزمة."} /></p>}
    </div>
    <div className="sticker-picker-actions">
      <button className="btn sm ghost" onClick={()=>edit()}><Localized text={"تنظيم حزمة شخصية"} /></button>
      {current?.id.startsWith('personal:') && <button className="btn sm ghost" onClick={()=>edit(current)}><Localized text={"تعديل الحزمة"} /></button>}
    </div>
    {editing && <Modal title="حزمة شخصية" onClose={()=>setEditing(false)}>
      <LocalizedInput className="input" placeholder="اسم الحزمة" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
      <p className="muted"><Localized text={"اختر حتى 30 ملصقاً من ملصقاتك المتاحة."} /></p>
      <div className="sticker-picker-grid selectable">{all.map(s=><button key={s.id} title={s.label} aria-label={s.label}
        className={selected.includes(s.id)?'selected':''} onClick={()=>setSelected(a=>a.includes(s.id)?a.filter(x=>x!==s.id):[...a,s.id].slice(0,30))}>
        <StickerArt sticker={s}/></button>)}</div>
      <div className="row"><button className="btn" disabled={saving || !name.trim() || !selected.length} onClick={()=>void save()}>حفظ · {selected.length}</button>
        {id && <button className="btn danger" disabled={saving} onClick={()=>{if(window.confirm('حذف الحزمة الشخصية؟ تبقى الملصقات في حسابك.'))void remove();}}><Localized text={"حذف الحزمة"} /></button>}</div>
    </Modal>}
  </div>;
}
