'use client';
import { useEffect, useState } from 'react';
const en:Record<string,string>={
 'الرئيسية':'Home','الأكاديمية':'Academy','الدردشة':'Chat','المتجر':'Store','المتصدرون':'Leaderboard','ملفي':'My profile',
 'ملفي الشخصي':'My profile','كل الأقسام':'All sections','قسم الترفيه':'Arcade','التقدم والمكافآت':'Progress & rewards',
 'غرفة الدبلجة':'Dubbing room','الاقتراحات والأخطاء':'Suggestions & reports','عن الموقع':'About','البحث الشامل':'Search',
 'تقويم المجتمع':'Community calendar','إحصائياتي':'My statistics','الفرق والمنافسات':'Teams & competitions',
 'الإشعارات':'Notifications','المظهر':'Appearance','العرض':'View','خروج':'Sign out','تحديث الصفحة':'Refresh',
 'إعدادات التطبيق':'App settings','سلسلة الدخول':'Login streak','سلسلة الدخول والجوائز':'Login streak & rewards',
 'الروليت الذهبية':'Golden roulette','لف الروليت الذهبية':'Spin golden roulette','إغلاق':'Close',
 'نبذة شخصية':'Bio','لم تُضف نبذة شخصية بعد.':'No bio yet.','الرصيد':'Balance','المتابعون':'Followers',
 'يتابع':'Following','زيارات ملفي':'Profile visits','الإنجازات':'Achievements','إعدادات البروفايل':'Profile settings',
 'المحادثات':'Conversations','غرف الدردشة':'Chat rooms','نوت الأعضاء':'Member notes','نوتك':'Your note',
 'أضف نوت':'Add a note','الفقاعات':'Bubbles','المميزة':'Premium','رسالة دردشة جديدة':'New chat message',
 'بانر الدردشة':'Chat banners','إرسال':'Send','اكتب رسالة…':'Write a message…','تسجيل صوتي':'Voice recording',
 'الملصقات':'Stickers','المزيد':'More','البحث':'Search','الدرس':'Lesson','الواجبات':'Homework',
 'إرسال الواجب':'Submit homework','رفع ملف':'Upload file','تسجيل مقطع':'Record clip','إزالة':'Remove',
 'حفظ':'Save','إلغاء':'Cancel','إعدادات':'Settings','المستوى':'Level','نقاط':'points','خبرة':'EXP',
 'قيد التقدم':'In progress','✓ استلمت':'✓ Claimed','عجلة الحظ':'Lucky wheel','صناديق الحظ':'Lucky boxes',
 'أعضاء متصلون':'Online members','الأعضاء المتصلون':'Online members','مرشد ZAIN7':'ZAIN7 guide',
 'المرشد':'Guide','اشرح هذا القسم':'Explain this section','تشغيل الصوت':'Play audio','الصوت':'Sound',
 'العضوية المميزة':'Premium membership','سجل النقاط':'Points history','الخصوصية':'Privacy',
 'الوصف الشخصي':'Bio','تغيير الصورة':'Change photo','خلفية البروفايل':'Profile background',
 'الألقاب الظاهرة (حتى 5)':'Visible titles (up to 5)','سجل التحديثات':'Update history',
 'غرفك المخفية':'Hidden rooms','غرفة للدردشة':'Chat room','عامة':'Public','خاصة':'Private',
 'ابحث عن محادثة أو غرفة':'Search conversations or rooms','فتح صندوق':'Open box',
 'إنجازاتي':'My achievements','تسجيل الدخول اليومي':'Daily login','تحتاج إصلاحاً':'Repair needed'
};
const originals=new WeakMap<Text,{source:string;shown:string}>();
export function LanguageSwitch(){
 const [lang,setLang]=useState<'ar'|'en'>('ar');
 useEffect(()=>{try{setLang(localStorage.getItem('hub-language')==='en'?'en':'ar');}catch{}},[]);
 useEffect(()=>{
  const root=document.documentElement;root.lang=lang;root.dir=lang==='ar'?'rtl':'ltr';
  function translate(node:Node){
   if(node.nodeType===Node.TEXT_NODE){
    const t=node as Text;if(!t.parentElement||t.parentElement.closest('script,style,textarea,input,pre,code,[contenteditable],.cc-messages,.cc-message-text,.profile-bio'))return;
    const old=originals.get(t),current=t.data,source=old&&current===old.shown?old.source:current;
    const trim=source.trim(),translated=lang==='en'?en[trim]:undefined;
    const shown=translated?source.replace(trim,translated):source;
    originals.set(t,{source,shown});if(current!==shown)t.data=shown;
   }else if(node.nodeType===Node.ELEMENT_NODE){for(const child of Array.from(node.childNodes))translate(child);}
  }
  translate(document.body);
  const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='characterData')translate(r.target);else r.addedNodes.forEach(translate);}});
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});return ()=>observer.disconnect();
 },[lang]);
 function toggle(){const next=lang==='ar'?'en':'ar';setLang(next);try{localStorage.setItem('hub-language',next);}catch{}}
 return <button className="language-switch" onClick={toggle} aria-label={lang==='ar'?'Switch to English':'التبديل إلى العربية'}>{lang==='ar'?'EN':'ع'}</button>;
}
