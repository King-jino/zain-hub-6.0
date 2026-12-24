'use client';
import { useEffect, useState } from 'react';

type View = 'mobile' | 'desktop';

/** يطبّق وضع العرض: على الهاتف في وضع «كمبيوتر» نوسّع نافذة العرض لتظهر نسخة سطح المكتب */
export function applyView(v: View) {
  document.documentElement.dataset.view = v;
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta) meta.setAttribute('content', v === 'desktop' && screen.width < 900 ? 'width=1100' : 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content');
}

export function ViewSync() {
  useEffect(() => { applyView((document.documentElement.dataset.view as View) || 'mobile'); }, []);
  return null;
}

export function ViewToggle() {
  const [view, setView] = useState<View>('mobile');
  useEffect(() => { setView((document.documentElement.dataset.view as View) || 'mobile'); }, []);
  function toggle() {
    const next: View = view === 'desktop' ? 'mobile' : 'desktop';
    applyView(next); setView(next);
    try { localStorage.setItem('view', next); } catch {}
  }
  const label = view === 'desktop' ? 'التبديل إلى وضع الهاتف' : 'التبديل إلى وضع الكمبيوتر';
  return <button className="iconbtn" onClick={toggle} aria-label={label} title={label}>{view === 'desktop' ? '📱' : '🖥️'}</button>;
}
