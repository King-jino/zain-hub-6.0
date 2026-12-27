'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { FRAMES, fmtDate, rpc } from '@/lib/util';
import { useMe } from '@/components/Me';
import { useToast } from '@/components/Toast';
import { Empty, Modal, Skeletons } from '@/components/Ui';
import { Avatar } from '@/components/Avatar';
import { CosmeticMarket } from '@/components/CosmeticMarket';
import { StickerMarket } from '@/components/StickerMarket';
import Link from 'next/link';
import { ShopExpLimits } from '@/components/ShopExpLimits';
import { discounted, useChatPremium } from '@/components/ChatBubbleShop';

type Product = { id: string; name: string; description: string | null; image_url: string | null; price: number; stock: number | null; terms: string | null; kind: string; grant_value: string | null };
type Purchase = { id: string; product_name: string; kind: string; grant_value: string | null; price: number; status: string; admin_note: string | null; created_at: string };

export default function StorePage() {
  const { me, refresh } = useMe();
  const {premium}=useChatPremium();
  const toast = useToast();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [mine, setMine] = useState<Purchase[]>([]);
  const [confirm, setConfirm] = useState<Product | null>(null);
  const [detail, setDetail] = useState<Product | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [stickerSection,setStickerSection]=useState(false);
  useEffect(()=>{setStickerSection(new URLSearchParams(window.location.search).get('section')==='stickers');},[]);

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: p }, { data: m }] = await Promise.all([
      sb.from('products').select('*').eq('active', true).order('price'),
      sb.from('purchases').select('*').order('created_at', { ascending: false }),
    ]);
    setProducts((p as Product[]) || []); setMine((m as Purchase[]) || []);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if(!products)return;
    const id=new URLSearchParams(window.location.search).get('product');
    if(id) setDetail(products.find(p=>p.id===id)||null);
  },[products]);

  async function buy() {
    if (!confirm) return;
    setBusy(true);
    try { await rpc('buy_product_quote', { p_product: confirm.id,p_expected:discounted(confirm.price,premium) }); toast.ok(`تمت عملية الشراء: ${confirm.name} 🎁`); setConfirm(null); await Promise.all([load(), refresh()]); }
    catch (e: any) { toast.err(e.message); }
    setBusy(false);
  }
  async function equip(kind: 'title' | 'frame', value: string | null) {
    try { await rpc('equip_item', { p_kind: kind, p_value: value }); toast.ok(value ? 'تم التفعيل' : 'تم الإلغاء'); refresh(); } catch (e: any) { toast.err(e.message); }
  }
  const owned = new Set(mine.filter((m) => m.status !== 'cancelled').map((m) => `${m.kind}:${m.grant_value}`));

  if(stickerSection)return <div className="stack"><div className="row between"><h1><Localized text={"الملصقات"} /></h1>
    <Link className="btn sm ghost" href="/store" onClick={()=>setStickerSection(false)}><Localized text={"العودة للمتجر"} /></Link></div><StickerMarket/></div>;

  return (
    <>
      <div className="page-heading row between"><div><h1><Localized text={"متجر النقاط"} /></h1><p className="muted"><Localized text={"تصفح المظاهر والمكافآت وافتح المنتج لمعرفة تفاصيله."} /></p></div><div className="row">{premium && <span className="premium-mark"><Localized text={"خصم 15%"} /></span>}{me && <span className="badge"><span className="xp">رصيدك ⭐ {me.xp_balance}</span></span>}</div></div>
      <ShopExpLimits/>
      <CosmeticMarket mode="store" />
      <StickerMarket />
      {!products ? <Skeletons /> : products.length === 0 ? <Empty icon="🛒" title="المتجر فارغ حالياً" hint="ستُضاف المكافآت قريباً" /> : (
        <section className="stack"><h2><Localized text={"منتجات المتجر"} /></h2>
          <LocalizedInput className="input" type="search" aria-label="البحث في المنتجات" placeholder="ابحث عن منتج" value={query} onChange={e => setQuery(e.target.value)} />
          <div className="market-grid">
          {products.filter(p => (p.name+' '+(p.description || '')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((p) => {
            const have = (p.kind === 'title' || p.kind === 'frame') && owned.has(`${p.kind}:${p.grant_value}`);
            const out = p.stock !== null && p.stock <= 0;
            const price=discounted(p.price,premium);
            const poor = !!me && me.xp_balance < price;
            return (
              <button type="button" key={p.id} className="market-item" onClick={() => setDetail(p)}>
                {p.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="cover" src={p.image_url} alt={p.name} loading="lazy" /> : <div className="cover" style={{ display: 'grid', placeItems: 'center', fontSize: '2.6rem' }}>🎁</div>}
                <h3>{p.name}</h3>
                {p.kind === 'exp' && <span className="badge blue">⚡ +{p.grant_value} EXP</span>}
                {p.kind === 'frame' && p.grant_value && <div className="row"><Avatar name={me?.username} url={me?.avatar_url} frame={p.grant_value} size={40} /><span className="muted"><Localized text={"معاينة الإطار"} /></span></div>}
                <div className="row between"><span className="xp">{premium && price!==p.price && <del className="muted">{p.price} </del>}{price} ⭐</span>{(have || out || poor) && <span className="badge">{have ? 'تملكه' : out ? 'نفدت' : 'الرصيد لا يكفي'}</span>}</div>
              </button>
            );
          })}
        </div>{query && !products.some(p => (p.name+' '+(p.description || '')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) && <p className="muted"><Localized text={"لا توجد منتجات مطابقة."} /></p>}</section>
      )}
      <section className="stack"><h2><Localized text={"مشترياتي"} /></h2>
        {mine.length === 0 ? <p className="muted"><Localized text={"لم تشترِ شيئاً بعد."} /></p> : mine.map((m) => (
          <div key={m.id} className="list-row">
            <div className="grow"><b>{m.product_name}</b><br /><span className="muted">{fmtDate(m.created_at)} · {m.price} ⭐</span>{m.admin_note && <p className="muted"><Localized text={"ملاحظة الإدارة:"} /> {m.admin_note}</p>}</div>
            <span className={`badge ${m.status === 'fulfilled' ? 'ok' : m.status === 'cancelled' ? 'bad' : 'warn'}`}>{m.status === 'fulfilled' ? <Localized text={"تم التسليم"} /> : m.status === 'cancelled' ? 'ملغاة' : 'قيد التنفيذ'}</span>
            {(m.kind === 'title' || m.kind === 'frame') && m.status !== 'cancelled' && m.grant_value && (
              (m.kind === 'title' ? me?.equipped_title : me?.equipped_frame) === m.grant_value
                ? <button className="btn sm ghost" onClick={() => equip(m.kind as any, null)}><Localized text={"إلغاء التفعيل"} /></button>
                : <button className="btn sm" onClick={() => equip(m.kind as any, m.grant_value)}><Localized text={"تفعيل"} /> {m.kind === 'frame' ? `(${FRAMES[m.grant_value] || ''})` : ''}</button>)}
          </div>))}
      </section>
      {detail && <Modal title={detail.name} onClose={() => setDetail(null)}>
        {detail.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img className="market-detail-image" src={detail.image_url} alt={detail.name} />}
        <p className="muted">{detail.description || 'لا يوجد وصف إضافي.'}</p>
        <div className="row">{premium && <span className="premium-mark"><Localized text={"خصم 15%"} /></span>}<span className="xp">
          {premium && <del className="muted">{detail.price} </del>}{discounted(detail.price,premium)} ⭐</span></div>
        {detail.kind==='exp' && <ShopExpLimits amount={Number(detail.grant_value)||1}/>}
        {detail.terms && <p className="muted">{detail.terms}</p>}
        <button className="btn" disabled={!me || me.xp_balance < discounted(detail.price,premium) || (detail.stock !== null && detail.stock <= 0) ||
          ((detail.kind === 'title' || detail.kind === 'frame') && owned.has(`${detail.kind}:${detail.grant_value}`))}
          onClick={() => { setConfirm(detail); setDetail(null); }}><Localized text={"متابعة الشراء"} /></button>
      </Modal>}
      {confirm && (
        <Modal title="تأكيد الشراء" onClose={() => setConfirm(null)}>
          <p>سيتم خصم <b className="xp">{discounted(confirm.price,premium)} ⭐</b> من رصيدك مقابل «{confirm.name}».</p>
          {confirm.terms && <div className="card"><b><Localized text={"شروط الاستخدام"} /></b><p className="muted">{confirm.terms}</p></div>}
          <button className="btn ok" disabled={busy} onClick={buy}>{busy ? 'جارٍ الشراء…' : <Localized text={"تأكيد الشراء"} />}</button>
        </Modal>
      )}
    </>
  );
}
