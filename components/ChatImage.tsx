'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { Modal } from './Ui';
import { useToast } from './Toast';

export function ChatImage({ src, messageId, views }: { src?:string; messageId:number; views?:number }) {
  const [open,setOpen]=useState(false), [url,setUrl]=useState(''), [zoom,setZoom]=useState(1), [busy,setBusy]=useState(false);
  const toast=useToast();
  useEffect(()=>()=>{ if(url.startsWith('blob:')) URL.revokeObjectURL(url); },[url]);
  async function show() {
    if(busy) return;
    setZoom(1);
    if(!views && src) { setUrl(src); setOpen(true); return; }
    setBusy(true);
    try {
      const res=await fetch('/api/chat-image/'+messageId,{method:'POST',cache:'no-store'});
      if(!res.ok) { const d=await res.json(); throw new Error(d.error || 'الصورة غير متاحة'); }
      setUrl(URL.createObjectURL(await res.blob())); setOpen(true);
    } catch(e:any) { toast.err(e.message); } finally { setBusy(false); }
  }
  function close() { setOpen(false); setUrl(''); }
  return <>
    {views ? <button className="chat-limited-button" disabled={busy} onClick={()=>void show()}>◉ صورة · {views} <Localized text={"مشاهدة"} /></button> :
      <LocalizedButton className="chat-image-open" onClick={()=>void show()} aria-label="تكبير الصورة">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="cc-message-image" src={src} alt="صورة في المحادثة" loading="lazy" />
      </LocalizedButton>}
    {open && <Modal title="عرض الصورة" onClose={close}>
      <div className="chat-image-viewport">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="الصورة" style={{width:zoom*100+'%',maxWidth:'none'}} />
      </div>
      <label className="f"><span>التكبير · {Math.round(zoom*100)}%</span>
        <input type="range" min={1} max={4} step={.25} value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
      <div className="row"><button className="btn ghost" onClick={()=>setZoom(z=>Math.min(4,z+.5))}>＋</button>
        <button className="btn ghost" onClick={()=>setZoom(z=>Math.max(1,z-.5))}>−</button>
        <button className="btn ghost" onClick={()=>setZoom(1)}><Localized text={"إعادة"} /></button></div>
    </Modal>}
  </>;
}
