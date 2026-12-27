'use client';
import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { useI18n } from '@/lib/i18n';
export const LocalizedInput=forwardRef<HTMLInputElement,ComponentPropsWithoutRef<'input'>>(function LocalizedInput(props,ref){
 const {t}=useI18n();
 return <input {...props} ref={ref} placeholder={props.placeholder?t(props.placeholder):undefined}
  aria-label={props['aria-label']?t(props['aria-label']):undefined} title={props.title?t(props.title):undefined}/>;
});
export const LocalizedTextarea=forwardRef<HTMLTextAreaElement,ComponentPropsWithoutRef<'textarea'>>(function LocalizedTextarea(props,ref){
 const {t}=useI18n();
 return <textarea {...props} ref={ref} placeholder={props.placeholder?t(props.placeholder):undefined}
  aria-label={props['aria-label']?t(props['aria-label']):undefined} title={props.title?t(props.title):undefined}/>;
});
export const LocalizedButton=forwardRef<HTMLButtonElement,ComponentPropsWithoutRef<'button'>>(function LocalizedButton(props,ref){
 const {t}=useI18n();
 return <button {...props} ref={ref} aria-label={props['aria-label']?t(props['aria-label']):undefined}
  title={props.title?t(props.title):undefined}/>;
});
