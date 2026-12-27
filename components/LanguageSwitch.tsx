'use client';
import { useEffect } from 'react';
import { initLocale, setLocale, useI18n } from '@/lib/i18n';
export function LocaleInit(){
 useEffect(()=>{initLocale();},[]);
 return null;
}
export function LanguageSwitch(){
 const {lang}=useI18n();
 useEffect(()=>{initLocale();},[]);
 return <button className="language-switch" onClick={()=>setLocale(lang==='ar'?'en':'ar')}
  aria-label={lang==='ar'?'Switch to English':'التبديل إلى العربية'}>{lang==='ar'?'EN':'ع'}</button>;
}
export function Localized({text}:{text:string}){
 const {t}=useI18n();
 return <>{t(text)}</>;
}
