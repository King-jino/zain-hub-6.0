'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
import { DubRoom } from '@/components/DubRoom';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
type Room = {id:string; title:string; video_url:string; music_url:string; script:string|null; points:number; exp:number};
type Submission = {room_id:string; status:string; feedback:string|null};
function Entry({ room, status, done }: {room:Room; status?:Submission; done:()=>void}) {
  const {me} = useMe(), toast = useToast();
  const [file,setFile] = useState<Blob|null>(null), [url,setUrl] = useState(''), [offset,setOffset] = useState(0), [busy,setBusy] = useState(false);
  useEffect(() => {
    if (!file) { setUrl(''); return; }
    const src = URL.createObjectURL(file); setUrl(src); return () => URL.revokeObjectURL(src);
  }, [file]);
  function pick(b:Blob) {
    if (!b.type.startsWith('audio/') || b.size>10485760) return toast.err('اختر صوتاً حتى 10 ميغابايت');
    setFile(b);
  }
  async function send() {
    if (!file || !me) return;
    setBusy(true);
    try {
      const mime=file.type.split(';')[0], ext=({'audio/mp4':'m4a','audio/mpeg':'mp3','audio/wav':'wav','audio/ogg':'ogg'} as Record<string,string>)[mime] || 'webm';
      const path=`${me.id}/dub-${crypto.randomUUID()}.${ext}`;
      const {error}=await supabase().storage.from('homework').upload(path,file,{contentType:mime});
      if (error) throw new Error(error.message);
      await rpc('submit_dubbing_room',{p_room:room.id,p_path:path,p_offset:offset});
      toast.ok('أُرسلت الدبلجة للمراجعة'); done();
    } catch(e) { toast.err(e instanceof Error ? e.message : 'تعذر الإرسال'); } finally { setBusy(false); }
  }
  return <div className="stack">
    {status?.feedback && <p className="muted">{status.feedback}</p>}
    {status?.status==='pending' ? <p><Localized text={"بانتظار المراجعة"} /></p> : status?.status==='accepted' ? <p>✅ دبلجتك مقبولة</p> : <>
      <DubRoom clip={room} take={url} offset={offset} onOffset={setOffset} onTake={pick} />
      <button className="btn" disabled={!file || busy} onClick={send}>{busy?'جارٍ الإرسال…':'إرسال الدبلجة'}</button>
    </>}
  </div>;
}
export default function Page() {
  const [rooms,setRooms]=useState<Room[]|null>(null), [subs,setSubs]=useState<Submission[]>([]), [selected,setSelected]=useState('');
  const [error,setError]=useState('');
  const load=useCallback(async () => {
    const sb=supabase();
    const [r,s]=await Promise.all([sb.from('dubbing_rooms').select('*').eq('published',true).order('created_at',{ascending:false}),
      sb.from('dubbing_submissions').select('room_id,status,feedback')]);
    if (r.error || s.error) { setError(r.error?.message || s.error?.message || 'تعذر التحميل'); return; }
    setRooms(r.data || []); setSubs(s.data || []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <div className="stack"><h1><Localized text={"🎙️ غرفة الدبلجة"} /></h1><p className="muted"><Localized text={"اختر مقطعاً وسجّل صوتك مع الموسيقى. تُمنح الجائزة بعد قبول الإدارة."} /></p>
    {error && <p role="alert">{error}</p>}
    {rooms?.length===0 && <p><Localized text={"لا توجد مقاطع متاحة حالياً."} /></p>}
    {rooms?.map(r => <section key={r.id} className="card stack"><button className="btn ghost" onClick={() => setSelected(selected===r.id?'':r.id)}>
      {r.title} · ⭐ {r.points} · EXP {r.exp}</button>
      {selected===r.id && <Entry room={r} status={subs.find(s=>s.room_id===r.id)} done={load} />}
    </section>)}
  </div>;
}
