'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { rpc } from '@/lib/util';
import { useToast } from './Toast';
export function DirectChatButton({userId}:{userId:string}) {
  const router=useRouter(), toast=useToast(); const [allowed,setAllowed]=useState<boolean|null>(null), [busy,setBusy]=useState(false);
  useEffect(() => { void rpc<boolean>('can_direct_chat',{p_user:userId}).then(setAllowed).catch(() => setAllowed(false)); },[userId]);
  if(allowed===null) return null;
  return <button className="btn ghost" disabled={!allowed || busy} onClick={async () => {
    setBusy(true); try { const id=await rpc<string>('open_direct_chat',{p_user:userId}); router.push('/chat?room='+id); }
    catch(e:any) { toast.err(e.message); } finally { setBusy(false); }
  }}>{allowed?'✉ محادثة خاصة':'🔒 المحادثة الخاصة مغلقة'}</button>;
}
export function DirectChatPrivacy() {
  const toast=useToast(); const [allowed,setAllowed]=useState<boolean|null>(null), [busy,setBusy]=useState(false);
  useEffect(() => { void rpc<boolean>('my_direct_preference').then(setAllowed).catch(e => toast.err(e.message)); },[toast]);
  return <label className="row"><input type="checkbox" checked={allowed===true} disabled={allowed===null || busy} onChange={async e => {
    const v=e.target.checked; setBusy(true);
    try { await rpc('set_direct_preference',{p_allowed:v}); setAllowed(v); toast.ok('تم حفظ خصوصية المحادثات'); }
    catch(err:any) { toast.err(err.message); } finally { setBusy(false); }
  }} /> <Localized text={"السماح بالمحادثات الخاصة"} /> <small className="muted"><Localized text={"تستطيع الإدارة التواصل معك"} /></small></label>;
}
