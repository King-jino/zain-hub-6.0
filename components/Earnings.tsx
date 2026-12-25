'use client';
import { useCallback, useEffect, useState } from 'react';
import { fmtNum, rpc } from '@/lib/util';
import { useChatPremium } from './ChatBubbleShop';
import { useMe } from './Me';
import { ShopExpLimits } from './ShopExpLimits';

type Row = { kind: string; unit: 'points' | 'exp' | 'exp_week'; used: number; cap: number | null; base_cap?: number };
const names: Record<string,string> = {
  daily_login:'الدخول اليومي',daily_challenge:'تحدي اليوم',special_challenge:'التحديات الخاصة',
  site_task_reward:'جوائز مهام الموقع',dubbing_reward:'جوائز الدبلجة',streak_reward:'جوائز سلسلة الدخول',
  contest_win:'المسابقات',chat:'الدردشة',homework:'واجبات الأكاديمية',shop:'شراء الخبرة',
  wheel:'عجلة الحظ',level_reward:'جوائز المستوى',admin_adjust:'تعديل الرصيد',donation_in:'التبرعات'
};
export function Earnings() {
  const { premium } = useChatPremium();
  const { settings } = useMe();
  const [rows,setRows] = useState<Row[] | null>(null);
  const [error,setError] = useState('');
  const load = useCallback(() => { setError(''); rpc<Row[]>('earning_status_v46').then(setRows).catch(e => setError(e.message)); }, []);
  useEffect(() => { load(); window.addEventListener('focus',load); return () => window.removeEventListener('focus',load); }, [load]);
  return <section className="card stack"><div className="row between"><h2>⭐ جمع النقاط والخبرة</h2>
    <button className="btn sm ghost" onClick={load}>تحديث</button></div>
    <p className="muted">تابع ما جمعته من كل نشاط والحد المتبقي. تتجدد الحدود اليومية حسب توقيت الموقع، وحد شراء الخبرة خلال آخر 7 أيام.</p>
    <ShopExpLimits/>
    {error ? <p role="alert">{error}</p> : !rows ? <p>جارٍ التحميل…</p> :
      (['points','exp','exp_week'] as const).map(unit => <div key={unit} className="stack">
        <h3>{unit === 'points' ? 'النقاط اليوم' : unit === 'exp' ? 'الخبرة اليوم' : 'الخبرة الأسبوعية'}</h3>
        {rows.filter(r => r.unit === unit && !['task_comment','task_like','task_repost','task_share'].includes(r.kind)).map(r => <div key={r.kind} className="list-row">
          <div className="grow stack" style={{gap:'.3rem'}}><b>{names[r.kind] || r.kind}</b>
            {premium && r.unit !== 'exp_week' && !['admin_adjust','admin_grant','donation_in','donation_out','shop'].includes(r.kind) &&
              Number((r.unit === 'points' ? settings?.xp : settings?.exp)?.[r.kind] || 0) > 0 &&
              <span className="reward-amount" dir="ltr"><del className="muted">{(r.unit === 'points' ? settings?.xp : settings?.exp)?.[r.kind]}</del>
                <b className="premium-mark">×2 · {Number((r.unit === 'points' ? settings?.xp : settings?.exp)?.[r.kind])*2}</b></span>}
            {r.cap !== null && <div className="bar"><i style={{width: `${r.cap > 0 ? Math.min(100,r.used/r.cap*100) : 100}%`}} /></div>}
          </div><span className="muted" dir="ltr">{fmtNum(r.used)} / {r.base_cap != null && <del>{fmtNum(r.base_cap)} </del>}{r.cap === null ? '∞' : fmtNum(r.cap)}</span>
          {premium && r.base_cap != null && <span className="premium-mark" dir="ltr">×2</span>}
          {r.cap !== null && <small className={r.used >= r.cap ? 'badge warn' : 'badge'}>{r.used >= r.cap ? 'بلغت الحد' : 'متاح'}</small>}
        </div>)}
      </div>)}
  </section>;
}
