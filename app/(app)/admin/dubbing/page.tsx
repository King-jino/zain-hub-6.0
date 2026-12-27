'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { DubRoom } from '@/components/DubRoom';
import { useToast } from '@/components/Toast';
type Room = {id?:string; title:string; video_url:string; music_url:string; script:string|null; points:number; exp:number; published:boolean};
type Pending = {id:string; audio_path:string; offset_ms:number; dubbing_rooms:Room; profiles:{username:string}; url?:string};
const blank:Room={title:'',video_url:'',music_url:'',script:'',points:20,exp:15,published:true};
export default function Page() {
  const toast=useToast();
  const [rooms,setRooms]=useState<Room[]>([]), [pending,setPending]=useState<Pending[]>([]), [f,setF]=useState<Room>(blank);
  const [busy,setBusy]=useState(false);
  const load=useCallback(async () => {
    const sb=supabase();
    const [r,s]=await Promise.all([sb.from('dubbing_rooms').select('*').order('created_at',{ascending:false}),
      sb.from('dubbing_submissions').select('id,audio_path,offset_ms,dubbing_rooms(*),profiles(username)').eq('status','pending')]);
    if (r.error || s.error) { toast.err('تعذر تحميل الدبلجة'); return; }
    setRooms(r.data || []);
    const rows=(s.data || []) as unknown as Pending[];
    await Promise.all(rows.map(async x => { x.url=(await sb.storage.from('homework').createSignedUrl(x.audio_path,3600)).data?.signedUrl; }));
    setPending(rows);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  async function upload(k:'video_url'|'music_url',file?:File) {
    if (!file) return;
    if (file.size>31457280) return toast.err('الحجم الأقصى 30 ميغابايت');
    setBusy(true);
    try {
      const src=URL.createObjectURL(file);
      const seconds=await new Promise<number>(resolve => { const el=document.createElement('video'); el.preload='metadata';
        el.onloadedmetadata=()=>resolve(el.duration); el.onerror=()=>resolve(NaN); el.src=src; });
      URL.revokeObjectURL(src);
      if (!(seconds>0 && seconds<=61)) throw new Error('المقطع حتى دقيقة واحدة');
      const key=`${crypto.randomUUID()}.${file.name.split('.').pop()?.replace(/[^a-z0-9]/gi,'') || 'mp4'}`;
      const bucket=supabase().storage.from('dubbing');
      const {error}=await bucket.upload(key,file,{contentType:file.type});
      if (error) throw new Error(error.message);
      setF(old=>({...old,[k]:bucket.getPublicUrl(key).data.publicUrl}));
    } catch(e) { toast.err(e instanceof Error ? e.message : 'تعذر الرفع'); } finally { setBusy(false); }
  }
  async function save() {
    if (!f.title.trim() || !/^https:\/\//.test(f.video_url) || !/^https:\/\//.test(f.music_url)) return toast.err('العنوان وروابط المقطع والموسيقى مطلوبة');
    const {error}=await supabase().from('dubbing_rooms').upsert(f);
    if (error) return toast.err(error.message);
    toast.ok('تم الحفظ'); setF(blank); void load();
  }
  async function review(id:string,accept:boolean) {
    const note=window.prompt('ملاحظات التقييم (اختياري)') || '';
    try { await rpc('review_dubbing_room',{p_id:id,p_accept:accept,p_feedback:note}); toast.ok('تم التقييم'); void load(); }
    catch(e) { toast.err(e instanceof Error ? e.message : 'تعذر التقييم'); }
  }
  return <div className="stack"><h1><Localized text={"إدارة غرفة الدبلجة"} /></h1>
    <h2><Localized text={"مشاركات بانتظار التقييم"} /></h2>{pending.map(p=><div className="card stack" key={p.id}>
      <b>{p.dubbing_rooms.title} · {p.profiles?.username}</b>
      {p.url && <DubRoom clip={p.dubbing_rooms} take={p.url} offset={p.offset_ms} />}
      <div className="row"><button className="btn ok" onClick={()=>review(p.id,true)}><Localized text={"قبول"} /></button><button className="btn danger" onClick={()=>review(p.id,false)}><Localized text={"إعادة المحاولة"} /></button></div>
    </div>)}
    <section className="card stack"><h2>{f.id?'تعديل مقطع':'مقطع دبلجة جديد'}</h2>
      <label className="f"><span><Localized text={"العنوان"} /></span><input className="input" value={f.title} onChange={e=>setF({...f,title:e.target.value})} /></label>
      {([['video_url','الفيديو','video/*'],['music_url','الموسيقى والمؤثرات','audio/*,video/mp4']] as const).map(([k,label,accept])=>
        <div className="stack" key={k}><label className="f"><span><Localized text={"رابط"} /> {label}</span><input className="input" dir="ltr" value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})} /></label>
          <input type="file" accept={accept} disabled={busy} onChange={e=>{void upload(k,e.target.files?.[0]);e.target.value='';}} /></div>)}
      <label className="f"><span><Localized text={"النص مع التوقيت"} /></span><textarea className="input" value={f.script || ''} onChange={e=>setF({...f,script:e.target.value})} /></label>
      {(['points','exp'] as const).map(k=><label className="f" key={k}><span>{k==='points'?<Localized text={"النقاط"} />:'الخبرة'}</span>
        <input className="input" type="number" min={0} max={10000} value={f[k]} onChange={e=>setF({...f,[k]:Math.max(0,Math.min(10000,Math.floor(Number(e.target.value)||0)))})} /></label>)}
      <label><input type="checkbox" checked={f.published} onChange={e=>setF({...f,published:e.target.checked})} /> <Localized text={"منشور"} /></label>
      <button className="btn" disabled={busy} onClick={save}><Localized text={"حفظ"} /></button>{f.id && <button className="btn ghost" onClick={()=>setF(blank)}><Localized text={"إلغاء"} /></button>}
    </section>
    {rooms.map(r=><div className="list-row" key={r.id}><span className="grow">{r.title}</span><button className="btn sm ghost" onClick={()=>setF(r)}><Localized text={"تعديل"} /></button></div>)}
  </div>;
}
