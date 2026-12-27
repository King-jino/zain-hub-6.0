'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { STATUS_LABELS } from '@/lib/util';
import { useI18n } from '@/lib/i18n';

export function Empty({ icon = '✨', title, hint }: { icon?: string; title: string; hint?: string }) {
  const {t}=useI18n();
  return <div className="empty"><span className="big">{icon}</span><b>{t(title)}</b>{hint && <p className="muted" style={{ marginTop: 4 }}>{t(hint)}</p>}</div>;
}
export function Skeletons({ n = 3 }: { n?: number }) {
  return <div className="grid">{Array.from({ length: n }).map((_, i) => <div key={i} className="skel" />)}</div>;
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const {t}=useI18n();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const titleId = useId();
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = dialog.current;
    panel?.focus();
    const h = (e: KeyboardEvent) => {
      if (!panel?.contains(document.activeElement)) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current(); }
      if (e.key !== 'Tab') return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
        .filter(el => el.getClientRects().length > 0);
      const first = items[0], last = items[items.length - 1];
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => { window.removeEventListener('keydown', h); previous?.focus(); };
  }, []);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={dialog} className="modal stack" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="row between"><h2 id={titleId}>{t(title)}</h2><button className="iconbtn" onClick={onClose} aria-label={t("إغلاق")}>✕</button></div>
        {children}
      </div>
    </div>
  );
}
export function StatusBadge({ status, method }: { status: string; method?: string | null }) {
  const {t}=useI18n();
  const cls = status === 'completed' || status === 'verified' ? 'ok' : status === 'pending' ? 'warn' : status === 'rejected' ? 'bad' : status === 'in_progress' ? 'blue' : '';
  const label = status === 'completed' ? (method === 'auto' ? 'تم التحقق ✓ مكتملة' : 'مكتملة ✓') : STATUS_LABELS[status] || status;
  return <span className={`badge ${cls}`}>{t(label)}</span>;
}
export function Progress({ pct }: { pct: number }) {
  return <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>;
}
