'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { FRAMES, fmtDate, uploadTo } from '@/lib/util';
import { useToast } from '@/components/Toast';
import { Modal, Skeletons } from '@/components/Ui';
import { CosmeticMarket } from '@/components/CosmeticMarket';

const blank = { id: '', name: '', description: '', image_url: '', price: '50', stock: '', terms: '', kind: 'item', grant_value: '', per_user_limit: '', active: true };

export default function Page() {
  const toast = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [f, setF] = useState<typeof blank | null>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: p }, { data: o }] = await Promise.all([
      sb.from('products').select('*').order('created_at', { ascending: false }),
      sb.from('purchases').select('*, profiles(username)').order('created_at', { ascending: false }).limit(100),
    ]);
    setItems(p || []); setOrders(o || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!f) return;
    const row = { name: f.name.trim(), description: f.description || null, image_url: f.image_url || null, price: Math.max(0, parseInt(f.price, 10) || 0),
      stock: f.stock === '' ? null : Math.max(0, parseInt(f.stock, 10) || 0), terms: f.terms || null, kind: f.kind, grant_value: f.kind === 'item' ? null : f.grant_value || null,
      per_user_limit: f.per_user_limit === '' ? null : parseInt(f.per_user_limit, 10), active: f.active };
    if (row.kind !== 'item' && !row.grant_value) return toast.err('حدد قيمة اللقب/الإطار');
    const sb = supabase();
    const { error } = f.id ? await sb.from('products').update(row).eq('id', f.id) : await sb.from('products').insert(row);
    if (error) return toast.err(error.message);
    toast.ok('تم الحفظ'); setF(null); load();
  }
  async function toggle(p: any) { await supabase().from('products').update({ active: !p.active }).eq('id', p.id); load(); }
  async function del(p: any) {
    if (!confirm('حذف المنتج؟ (المشتريات السابقة تبقى محفوظة)')) return;
    const { error } = await supabase().from('products').delete().eq('id', p.id); error ? toast.err(error.message) : load();
  }
  async function order(o: any, status: string) {
    const note = status === 'cancelled' ? prompt('ملاحظة للمستخدم (اختياري)') : null;
    const { error } = await supabase().from('purchases').update({ status, admin_note: note || null }).eq('id', o.id);
    if (error) return toast.err(error.message);
    if (status === 'cancelled') toast.ok('أُلغي الطلب — استرجع النقاط يدوياً من «المستخدمون» إن لزم');
    load();
  }
  async function img(file?: File) { if (!file || !f) return; try { const up = await uploadTo('products', 'items', file); setF({ ...f, image_url: up.publicUrl }); } catch (e: any) { toast.err(e.message); } }
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<any>) => f && setF({ ...f, [k]: k === 'active' ? e.target.checked : e.target.value });

  return (
    <>
      <div className="row between"><h1><Localized text={"🛍️ إدارة المتجر"} /></h1><button className="btn" onClick={() => setF({ ...blank })}><Localized text={"+ منتج جديد"} /></button></div>
      <CosmeticMarket mode="admin" />
      {!items ? <Skeletons /> : (
        <div className="table-wrap"><table><thead><tr><th><Localized text={"المنتج"} /></th><th><Localized text={"النوع"} /></th><th><Localized text={"السعر"} /></th><th><Localized text={"الكمية"} /></th><th><Localized text={"الحالة"} /></th><th /></tr></thead>
          <tbody>{items.map((p) => (<tr key={p.id}><td><b>{p.name}</b></td><td>{p.kind === 'item' ? 'مكافأة' : p.kind === 'exp' ? `+${p.grant_value} EXP` : p.kind === 'title' ? `لقب: ${p.grant_value}` : `إطار: ${FRAMES[p.grant_value] || p.grant_value}`}</td><td>{p.price}</td><td>{p.stock ?? '∞'}</td>
            <td><span className={`badge ${p.active ? 'ok' : 'warn'}`}>{p.active ? 'مفعّل' : 'معطّل'}</span></td>
            <td className="row" style={{ flexWrap: 'nowrap' }}><button className="btn sm ghost" onClick={() => setF({ ...blank, ...p, price: String(p.price), stock: p.stock ?? '', per_user_limit: p.per_user_limit ?? '', description: p.description || '', image_url: p.image_url || '', terms: p.terms || '', grant_value: p.grant_value || '' })}><Localized text={"تعديل"} /></button>
              <button className="btn sm ghost" onClick={() => toggle(p)}>{p.active ? 'تعطيل' : <Localized text={"تفعيل"} />}</button><button className="btn sm danger" onClick={() => del(p)}><Localized text={"حذف"} /></button></td></tr>))}</tbody></table></div>)}
      <h2><Localized text={"طلبات الشراء"} /></h2>
      <div className="table-wrap"><table><thead><tr><th><Localized text={"المستخدم"} /></th><th><Localized text={"المنتج"} /></th><th><Localized text={"السعر"} /></th><th><Localized text={"التاريخ"} /></th><th><Localized text={"الحالة"} /></th><th /></tr></thead>
        <tbody>{orders.map((o) => (<tr key={o.id}><td>{o.profiles?.username}</td><td>{o.product_name}</td><td>{o.price}</td><td>{fmtDate(o.created_at)}</td><td>{o.status === 'pending' ? 'قيد التنفيذ' : o.status === 'fulfilled' ? <Localized text={"تم التسليم"} /> : 'ملغاة'}</td>
          <td className="row" style={{ flexWrap: 'nowrap' }}>{o.status === 'pending' && <><button className="btn sm ok" onClick={() => order(o, 'fulfilled')}><Localized text={"تم التسليم"} /></button><button className="btn sm danger" onClick={() => order(o, 'cancelled')}><Localized text={"إلغاء"} /></button></>}</td></tr>))}</tbody></table></div>
      {f && (
        <Modal title={f.id ? 'تعديل منتج' : 'منتج جديد'} onClose={() => setF(null)}>
          <form className="stack" onSubmit={save}>
            <label className="f"><span><Localized text={"الاسم"} /></span><input className="input" required value={f.name} onChange={set('name')} /></label>
            <label className="f"><span><Localized text={"الوصف"} /></span><textarea className="input" rows={2} value={f.description} onChange={set('description')} /></label>
            <label className="f"><span><Localized text={"الصورة"} /></span><LocalizedInput className="input" dir="ltr" value={f.image_url} onChange={set('image_url')} placeholder="رابط أو ارفع ملفاً" /><input type="file" accept="image/*" onChange={(e) => img(e.target.files?.[0])} /></label>
            <div className="row"><label className="f grow"><span><Localized text={"السعر بالنقاط"} /></span><input className="input" type="number" min={0} required value={f.price} onChange={set('price')} /></label>
              <label className="f grow"><span><Localized text={"الكمية (فارغ = غير محدود)"} /></span><input className="input" type="number" min={0} value={f.stock} onChange={set('stock')} /></label></div>
            <div className="row"><label className="f grow"><span><Localized text={"النوع"} /></span><select className="input" value={f.kind} onChange={set('kind')}><option value="item"><Localized text={"مكافأة تُسلَّم يدوياً"} /></option><option value="title"><Localized text={"لقب"} /></option><option value="frame"><Localized text={"إطار صورة"} /></option><option value="exp"><Localized text={"حزمة EXP"} /></option></select></label>
              <label className="f grow"><span><Localized text={"حد الشراء لكل مستخدم"} /></span><input className="input" type="number" min={1} value={f.per_user_limit} onChange={set('per_user_limit')} /></label></div>
            {f.kind === 'exp' && <label className="f"><span><Localized text={"مقدار EXP"} /></span><input className="input" type="number" min={1} value={f.grant_value} onChange={set('grant_value')} /></label>}
            {f.kind === 'title' && <label className="f"><span><Localized text={"نص اللقب"} /></span><input className="input" value={f.grant_value} onChange={set('grant_value')} /></label>}
            {f.kind === 'frame' && <label className="f"><span><Localized text={"الإطار"} /></span><select className="input" value={f.grant_value} onChange={set('grant_value')}><option value=""><Localized text={"اختر"} /></option>{Object.entries(FRAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
            <label className="f"><span><Localized text={"شروط الاستخدام"} /></span><textarea className="input" rows={2} value={f.terms} onChange={set('terms')} /></label>
            <label className="row"><input type="checkbox" checked={f.active} onChange={set('active')} /> <Localized text={"مفعّل في المتجر"} /></label>
            <button className="btn"><Localized text={"حفظ"} /></button>
          </form>
        </Modal>)}
    </>
  );
}
