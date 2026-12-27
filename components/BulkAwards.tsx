'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useRef, useState } from 'react';
import { rpc } from '@/lib/util';
import { Modal } from './Ui';
import { useToast } from './Toast';
export function BulkAwards({ids,all,clear,onDone}:{ids:string[];all:boolean;clear:()=>void;onDone:()=>void}) {
  const toast=useToast(), request=useRef('');
  const [open,setOpen]=useState(false), [points,setPoints]=useState('0'), [exp,setExp]=useState('0'), [reason,setReason]=useState(''), [busy,setBusy]=useState(false);
  const valid=[points,exp].every(v => v!=='' && Number.isSafeInteger(Number(v)) && Number(v)>=0 && Number(v)<=1000000) && Number(points)+Number(exp)>0 && !!reason.trim();
  async function submit() {
    if(!valid || busy) return; setBusy(true);
    try { const n=await rpc<number>('admin_bulk_award',{p_users:ids,p_all:all,p_points:Number(points),p_exp:Number(exp),p_reason:reason,p_request:request.current});
      toast.ok('تم منح الجوائز إلى '+n+' عضو'); setOpen(false); clear(); onDone();
    } catch(e:any) { toast.err(e.message); } finally { setBusy(false); }
  }
  return <><button className="btn" disabled={!all && !ids.length} onClick={() => { request.current=crypto.randomUUID(); setPoints('0'); setExp('0'); setReason(''); setOpen(true); }}>
    <Localized text={"🎁 منح جماعي"} /> {all?'للجميع':'('+ids.length+')'}</button>
    {open && <Modal title="منح النقاط والخبرة" onClose={() => { if(!busy) setOpen(false); }}>
      <p className="muted">سيحصل {all?'جميع الأعضاء غير المحظورين':ids.length+' عضو محدد'} <Localized text={"على القيم التالية لكل عضو."} /></p>
      <label className="f"><Localized text={"النقاط"} /><input className="input" type="number" min={0} max={1000000} value={points} onChange={e => setPoints(e.target.value)} /></label>
      <label className="f"><Localized text={"الخبرة EXP"} /><input className="input" type="number" min={0} max={1000000} value={exp} onChange={e => setExp(e.target.value)} /></label>
      <label className="f"><Localized text={"سبب المنح"} /><textarea className="input" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button className="btn" disabled={!valid || busy} onClick={submit}><Localized text={"تأكيد المنح"} /></button>
    </Modal>}</>;
}
