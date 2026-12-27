'use client';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { fmtNum, rpc } from '@/lib/util';
import { useMe } from './Me';
import { useToast } from './Toast';
import { Modal } from './Ui';
import { CosmeticAvatar, themeStyle } from './CosmeticVisuals';
import { discounted, useChatPremium } from './ChatBubbleShop';

type Item = { code: string; kind: 'theme' | 'frame'; name: string; description: string; price: number; min_level: number; active: boolean };
export function CosmeticMarket({ mode }: { mode: 'store' | 'admin' | 'equip' }) {
  const { me, refresh } = useMe();
  const {premium}=useChatPremium();
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [owned, setOwned] = useState<string[]>([]);
  const [kind, setKind] = useState<'theme' | 'frame'>('theme');
  const [selected, setSelected] = useState<Item | null>(null);
  const [price, setPrice] = useState('');
  const [level, setLevel] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    if (!me?.id) return;
    const [{ data: catalog, error: e }, { data: purchases, error: pe }] = await Promise.all([
      supabase().from('cosmetic_catalog').select('*').order('min_level').order('code'),
      supabase().from('cosmetic_ownership').select('code').eq('user_id', me.id),
    ]);
    setError(!!e || !!pe); setItems((catalog as Item[]) || []);
    setOwned((purchases || []).map((x: { code: string }) => x.code));
  }, [me?.id]);
  useEffect(() => { void load(); }, [load]);
  function open(item: Item) {
    setSelected(item); setPrice(String(item.price)); setLevel(String(item.min_level)); setActive(item.active);
  }
  async function submit() {
    if (!selected || busy) return;
    const p = Number(price), l = Number(level);
    if (mode === 'admin' && (!Number.isSafeInteger(p) || p < 0 || p > 100000000 || !Number.isInteger(l) || l < 1 || l > 100)) return;
    setBusy(true);
    try {
      if (mode === 'admin') await rpc('admin_update_cosmetic', { p_code: selected.code, p_price: p, p_level: l, p_active: active });
      else await rpc('buy_cosmetic_quote', { p_code: selected.code, p_list: selected.price, p_expected:discounted(selected.price,premium) });
      toast.ok(mode === 'admin' ? 'تم حفظ الإعدادات' : 'تم شراء التخصيص');
      setSelected(null); await Promise.all([load(), refresh()]);
    } catch (e: any) { toast.err(e.message); }
    finally { setBusy(false); }
  }
  async function equip(code: string | null) {
    if (busy) return;
    setBusy(true);
    try { await rpc('equip_cosmetic', { p_kind: kind, p_code: code }); await refresh(); toast.ok('تم تحديث المظهر'); }
    catch (e: any) { toast.err(e.message); }
    finally { setBusy(false); }
  }
  const visible = (items || []).filter(i => i.kind === kind && (mode !== 'equip' || owned.includes(i.code)) && (mode !== 'store' || i.active));
  const equipped = kind === 'theme' ? me?.cosmetic_theme : me?.cosmetic_frame;
  return <section className="stack cosmetic-market">
    <h2>{mode === 'admin' ? 'إدارة تخصيصات البروفايل' : mode === 'equip' ? 'المظاهر التي تملكها' : '✨ متجر مظاهر البروفايل'}</h2>
    <div className="tabs">{(['theme','frame'] as const).map(k => <button key={k} className={`tab ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{k === 'theme' ? 'التخصيصات' : 'الإطارات'}</button>)}</div>
    {error ? <p className="muted"><Localized text={"تعذر تحميل المتجر. تأكد من تحديث قاعدة البيانات."} /></p> : !items ? <p className="muted"><Localized text={"جارٍ التحميل…"} /></p> :
      visible.length === 0 ? <p className="muted">{mode === 'equip' ? 'لا تملك عناصر من هذا النوع بعد.' : 'لا توجد عناصر.'}</p> :
      <div className={mode === 'store' ? 'market-grid' : 'cosmetic-grid'}>{visible.map(item => {
        const have = owned.includes(item.code), eligible = (me?.level || 0) >= item.min_level;
        const shownPrice=mode==='store'?discounted(item.price,premium):item.price;
        const poor = (me?.xp_balance || 0) < shownPrice;
        if (mode === 'store') return <button type="button" key={item.code} className="market-item" onClick={() => open(item)}>
          <div className={kind === 'theme' ? 'cosmetic-swatch' : 'cosmetic-frame-preview'} style={kind === 'theme' ? themeStyle(item.code) : undefined}>
            {kind === 'theme' ? <span>✦</span> : <CosmeticAvatar name={me?.username} url={me?.avatar_url} frame={item.code} size={48} />}
          </div>
          <h3>{item.name}</h3><span className="xp">{fmtNum(shownPrice)} ⭐</span>
          <span className="badge blue"><Localized text={"المستوى"} /> {item.min_level}</span>
        </button>;
        return <div key={item.code} className="card stack cosmetic-card">
          <div className={kind === 'theme' ? 'cosmetic-swatch' : 'cosmetic-frame-preview'} style={kind === 'theme' ? themeStyle(item.code) : undefined}>
            {kind === 'theme' ? <span>✦</span> : <CosmeticAvatar name={me?.username} url={me?.avatar_url} frame={item.code} size={48} />}
          </div>
          <div><h3>{item.name}</h3><p className="muted">{item.description}</p></div>
          <div className="row"><span className="badge blue"><Localized text={"المستوى"} /> {item.min_level}</span><span className="xp">⭐ {fmtNum(shownPrice)}</span>{!item.active && <span className="badge bad"><Localized text={"متوقف"} /></span>}</div>
          {mode === 'admin' ? <button className="btn sm ghost" onClick={() => open(item)}><Localized text={"تعديل السعر والمستوى"} /></button> :
            mode === 'equip' ? <button className="btn sm" disabled={busy || equipped === item.code || !eligible} onClick={() => equip(item.code)}>{equipped === item.code ? 'مفعّل' : !eligible ? 'المستوى غير كافٍ' : <Localized text={"تفعيل"} />}</button> :
              <button className="btn sm" disabled={have || !eligible || poor || !me} onClick={() => open(item)}>{have ? 'مملوك' : !eligible ? 'مستوى مقفل' : poor ? 'رصيد غير كافٍ' : <Localized text={"شراء"} />}</button>}
        </div>;
      })}</div>}
    {mode === 'equip' && <div className="row">{equipped && <button className="btn sm ghost" disabled={busy} onClick={() => equip(null)}><Localized text={"إزالة"} /> {kind === 'theme' ? 'التخصيص' : <Localized text={"الإطار"} />}</button>}<Link href="/store" className="btn sm ghost"><Localized text={"زيارة المتجر"} /></Link></div>}
    {selected && <Modal title={mode === 'admin' ? `تعديل ${selected.name}` : `شراء ${selected.name}`} onClose={() => { if (!busy) setSelected(null); }}>
      {mode === 'admin' ? <>
        <label className="f"><span><Localized text={"السعر بالنقاط"} /></span><input className="input" type="number" min={0} max={100000000} value={price} onChange={e => setPrice(e.target.value)} /></label>
        <label className="f"><span><Localized text={"المستوى المطلوب"} /></span><input className="input" type="number" min={1} max={100} value={level} onChange={e => setLevel(e.target.value)} /></label>
        <label className="row"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /><Localized text={"متاح للبيع"} /></label>
      </> : <>
        <div className={selected.kind === 'theme' ? 'cosmetic-swatch' : 'cosmetic-frame-preview'} style={selected.kind === 'theme' ? themeStyle(selected.code) : undefined}>
          {selected.kind === 'theme' ? <span>✦</span> : <CosmeticAvatar name={me?.username} url={me?.avatar_url} frame={selected.code} size={48} />}
        </div>
        <p className="muted">{selected.description}</p><span className="badge blue"><Localized text={"المستوى"} /> {selected.min_level}</span>
        <p>سيُخصم {premium && <del className="muted">{fmtNum(selected.price)} </del>}<b className="xp">{fmtNum(discounted(selected.price,premium))} ⭐</b> من رصيدك.</p>
        {premium && <span className="premium-mark"><Localized text={"خصم 15%"} /></span>}
      </>}
      <button className="btn ok" disabled={busy || (mode === 'store' && (owned.includes(selected.code) || (me?.level || 0) < selected.min_level || (me?.xp_balance || 0) < discounted(selected.price,premium))) || (mode === 'admin' && (price === '' || level === '' || !Number.isSafeInteger(Number(price)) || Number(price) < 0 || Number(price) > 100000000 || !Number.isInteger(Number(level)) || Number(level) < 1 || Number(level) > 100))} onClick={submit}>{busy ? 'جارٍ التنفيذ…' : mode === 'admin' ? <Localized text={"حفظ"} /> : <Localized text={"تأكيد الشراء"} />}</button>
    </Modal>}
  </section>;
}
