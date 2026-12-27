'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { fmtDate, rpc } from '@/lib/util';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Skeletons } from '@/components/Ui';
import { useChatPremium } from '@/components/ChatBubbleShop';

const COLORS = ['#3b82f6', '#6d5df6', '#0ea5e9', '#a78bfa', '#2563eb', '#8b5cf6'];

export function WheelGame() {
  const { me, settings, refresh } = useMe();
  const {premium}=useChatPremium();
  const toast = useToast();
  const [rot, setRot] = useState(0);
  const pending=useRef<{label:string;xp:number;cost:number}|null>(null),fallback=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [spinning, setSpinning] = useState(false);
  const [used, setUsed] = useState<number | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [result, setResult] = useState<{ label: string; xp: number } | null>(null);

  const load = useCallback(async () => {
    if(!me?.id) return;
    const { data } = await supabase().from('wheel_spins').select('*').eq('user_id',me.id).order('created_at', { ascending: false }).limit(100);
    const since = new Date(); since.setHours(0, 0, 0, 0);
    setHistory(data || []);
    // عدّاد المحاولات الدقيق يتحقق منه الخادم؛ هذا للعرض فقط (توقيت المتصفح)
    setUsed((data || []).filter((s: any) => new Date(s.created_at) >= since).length);
  }, [me?.id]);
  useEffect(() => { load(); }, [load]);

  const w = settings?.wheel;
  const prizes = w?.prizes || [];
  const seg = prizes.length ? 360 / prizes.length : 0;
  const paths = useMemo(() => prizes.map((_, i) => {
    const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
    const p = (a: number) => `${150 + 140 * Math.cos(a)} ${150 + 140 * Math.sin(a)}`;
    return { d: `M150 150 L${p(a0)} A140 140 0 ${seg > 180 ? 1 : 0} 1 ${p(a1)} Z`, tx: 150 + 92 * Math.cos((a0 + a1) / 2), ty: 150 + 92 * Math.sin((a0 + a1) / 2), ang: (i + 0.5) * seg };
  }), [prizes, seg]);

  function finish(){
    const r=pending.current;if(!r)return;
    pending.current=null;if(fallback.current)clearTimeout(fallback.current);
    setResult(r);setSpinning(false);void refresh();void load();
    r.xp>0?toast.ok('مبروك! ربحت '+r.label):toast.err('حظ أوفر في المرة القادمة');
  }
  useEffect(()=>()=>{if(fallback.current)clearTimeout(fallback.current);},[]);
  async function spin() {
    if(spinning || !w)return;
    setSpinning(true);setResult(null);
    try{
      const r=await rpc<{label:string;xp:number;cost:number}>('spin_wheel');
      const idx=Math.max(0,prizes.findIndex(p=>p.label===r.label));
      const center=(idx+.5)*seg;
      const current=((rot%360)+360)%360;
      const next=rot+360*6+((360-center-current+360)%360);
      pending.current=r;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        setRot(next);fallback.current=setTimeout(finish,6200);
      }));
    }catch(e:any){toast.err(e.message);setSpinning(false);}
  }  if (!w || !me) return <Skeletons n={1} />;
  const free = Math.max(0, w.free_per_day + (premium?1:0) - (used || 0));
  const left = Math.max(0, w.max_per_day + (premium?1:0) - (used || 0));
  return (
    <>
      <div><h1><Localized text={"🎡 عجلة الحظ"} /></h1><p className="muted">{w.free_per_day+(premium?1:0)} محاولة مجانية يومياً، وبعدها بـ {w.cost} نقطة للمحاولة (حتى {w.max_per_day+(premium?1:0)} يومياً).</p>
        {premium && <span className="badge">✨ الحظ الذهبي · وزن فرص الجوائز الموجبة أعلى بـ 50% وجوائز النقاط مضاعفة</span>}</div>
      <div className="card stack center">
        <div className={'wheel-box '+(spinning?'wheel-spinning':'')}>
          <div className="pointer">▼</div>
          <svg onTransitionEnd={e=>{if(e.propertyName==='transform')finish();}} className="w" viewBox="0 0 300 300" style={{ transform: `rotate(${rot}deg)` }} aria-label="عجلة الحظ">
            {paths.map((p, i) => (
              <g key={i}><path d={p.d} fill={COLORS[i % COLORS.length]} stroke="#0b1228" strokeWidth="2" />
                <text x={p.tx} y={p.ty} fill="#fff" fontSize="13" fontWeight="800" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${p.ang} ${p.tx} ${p.ty})`}>{prizes[i].label}</text></g>
            ))}
            <circle cx="150" cy="150" r="22" fill="#0b1228" stroke="#a78bfa" strokeWidth="3" />
          </svg>
        </div>
        <button className="btn" style={{ margin: '0 auto', minWidth: 220 }} disabled={spinning || left === 0 || (free === 0 && me.xp_balance < w.cost)} onClick={spin}>
          {spinning ? 'تدور…' : left === 0 ? 'انتهت محاولات اليوم' : free > 0 ? `لف العجلة (مجاناً — متبقي ${free})` : `لف العجلة (${w.cost} ⭐)`}
        </button>
        {result && <h2>{result.xp > 0 ? `🎉 ربحت ${result.label}` : '😅 لا شيء هذه المرة'}</h2>}
      </div>
      <section className="stack"><h2><Localized text={"آخر محاولاتك"} /></h2>
        {history.length === 0 ? <p className="muted"><Localized text={"لم تلعب بعد."} /></p> : history.slice(0, 10).map((h) => (
          <div key={h.id} className="list-row"><span className="grow">{h.prize_label}</span>{h.cost > 0 && <span className="badge">-{h.cost}</span>}<span className="muted">{fmtDate(h.created_at)}</span></div>))}
      </section>
    </>
  );
}
