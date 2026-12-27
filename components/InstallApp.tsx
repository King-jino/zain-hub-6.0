'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { useEffect, useState } from 'react';

export function InstallApp() {
  const [prompt, setPrompt] = useState<any>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone) return;
    try { if (localStorage.getItem('install-dismissed')) return; } catch {}
    setHidden(false);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e); };
    const onDone = () => setHidden(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onDone);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onDone); };
  }, []);

  if (hidden || (!prompt && !ios)) return null;
  function close() { setHidden(true); try { localStorage.setItem('install-dismissed', '1'); } catch {} }
  async function install() { prompt.prompt(); await prompt.userChoice; setPrompt(null); }

  return (
    <div className="install-bar" role="region" aria-label="تثبيت التطبيق">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <span className="grow">{prompt ? 'ثبّت تطبيق ZAIN HUB على جهازك' : 'للتثبيت: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»'}</span>
      {prompt && <button className="btn sm" onClick={install}>تثبيت</button>}
      <LocalizedButton className="btn sm ghost" onClick={close} aria-label="إغلاق">✕</LocalizedButton>
    </div>
  );
}
