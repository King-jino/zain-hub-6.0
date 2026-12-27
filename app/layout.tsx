import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/Toast';
import { ViewSync } from '@/components/ViewToggle';
import { InstallApp } from '@/components/InstallApp';
import { NativeBridge } from '@/components/NativeBridge';
import { AudioFocus } from '@/components/AudioFocus';
import { LocaleInit } from '@/components/LanguageSwitch';
import './globals.css';
import './design-46.css';
import './design-50.css';
import './design-60.css';
import './design-03.css';
import './design-65.css';
import './design-70.css';
import './design-75.css';
import './design-80.css';
import './design-81.css';
import './design-85.css';
import './design-86.css';
import './design-guide-voice.css';
import './design-86-update.css';
import './design-90.css';
import './design-91.css';
import './design-92.css';
import './design-71.css';
import './design-94.css';
import './design-95.css';
import './design-96.css';
import './design-97.css';
import './design-98.css';
import './design-99.css';
import './design-101.css';

export const metadata: Metadata = {
  title: 'ZAIN7 HUB — مجتمع ZAIN7_VA',
  description: 'اجمع النقاط، نافس المتابعين، واستبدل مكافآتك في مجتمع زين.',
  applicationName: 'ZAIN HUB',
  appleWebApp: { capable: true, title: 'ZAIN HUB', statusBarStyle: 'black' },
};
export const viewport: Viewport = { themeColor: '#152238', width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content' };

const themeScript = `try{var d=document.documentElement,t=localStorage.getItem('theme');if(t)d.dataset.theme=t;var v=localStorage.getItem('view');if(v!=='mobile'&&v!=='desktop')v=(window.innerWidth>=900&&window.innerHeight>=600?'desktop':'mobile');d.dataset.view=v}catch(e){document.documentElement.dataset.view='mobile'}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="dark" data-view="mobile" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet" />
      </head>
      <body><LocaleInit /><ViewSync /><NativeBridge /><AudioFocus /><ToastProvider>{children}</ToastProvider><InstallApp /></body>
    </html>
  );
}
