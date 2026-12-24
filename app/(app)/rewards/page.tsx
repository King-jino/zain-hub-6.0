'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useMe } from '@/components/Me';
type Reward = { days:number; points:number; exp:number };
export default function Page() {
  const {me} = useMe();
  const [rewards,setRewards] = useState<Reward[]>([]), [claimed,setClaimed] = useState<number[]>([]);
  useEffect(() => {
    if (!me) return;
    const sb = supabase();
    Promise.all([sb.from('login_streak_rewards').select('*').order('days'),
      sb.from('login_streak_claims').select('days').eq('user_id',me.id)]).then(([r,c]) => {
        setRewards(r.data || []); setClaimed((c.data || []).map((x:{days:number}) => x.days));
      });
  }, [me]);
  return <div className="stack"><h1>🔥 جوائز سلسلة الدخول</h1><p>سلسلتك الحالية {me?.login_streak || 0} يوم. تُمنح كل جائزة مرة واحدة للحساب.</p>
    {rewards.map(r => <div className="card row between" key={r.days}><b>{r.days} أيام متتالية</b>
      <span className="xp">⭐ {r.points} · EXP {r.exp}</span><span className="badge">{claimed.includes(r.days)?'استُلمت':'لم تُستلم بعد'}</span></div>)}</div>;
}
