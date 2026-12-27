'use client';
import { useSyncExternalStore } from 'react';
import { extraEnglish } from './i18n-extra';
import { messagesEnglish } from './i18n-messages';
export type Locale='ar'|'en';
const english:Record<string,string>={
 'الرئيسية':'Home','الأكاديمية':'Academy','الدردشة':'Chat','المتجر':'Store','المتصدرون':'Leaderboard','ملفي':'My profile',
 'ملفي الشخصي':'My profile','كل الأقسام':'All sections','قسم الترفيه':'Arcade','التقدم والمكافآت':'Progress & rewards',
 'غرفة الدبلجة':'Dubbing room','الاقتراحات والأخطاء':'Suggestions & reports','عن الموقع':'About','البحث الشامل':'Search',
 'تقويم المجتمع':'Community calendar','إحصائياتي':'My statistics','الفرق والمنافسات':'Teams & competitions',
 'الإشعارات':'Notifications','المظهر':'Appearance','العرض':'View','خروج':'Sign out','تحديث الصفحة':'Refresh page',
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
 'المرشد':'Guide','اشرح هذا القسم':'Explain this section','تشغيل الصوت':'Play audio','الصوت':'Sound',
 'العضوية المميزة':'Premium membership','سجل النقاط':'Points history','الخصوصية':'Privacy',
 'الوصف الشخصي':'Bio','تغيير الصورة':'Change photo','خلفية البروفايل':'Profile background',
 'الألقاب الظاهرة (حتى 5)':'Visible titles (up to 5)','سجل التحديثات':'Update history',
 'غرفك المخفية':'Hidden rooms','غرفة للدردشة':'Chat room','عامة':'Public','خاصة':'Private',
 'ابحث عن محادثة أو غرفة':'Search conversations or rooms','فتح صندوق':'Open box',
 'تسجيل الدخول اليومي':'Daily login','تحتاج إصلاحاً':'Repair needed',
 'الألعاب':'Games','فتح':'Open','الجوائز':'Rewards','شراء':'Buy','بيع':'Sell','تأكيد':'Confirm',
 'الملف الشخصي':'Profile','الرسائل':'Messages','المستخدمون':'Users','الإدارة':'Administration',
 'الدرس الأول':'First lesson','الدروس':'Lessons','الواجب':'Homework','قراءة الدرس':'Read lesson',
 'تفاصيل':'Details','المهام':'Tasks','التحديات':'Challenges','طرق جمع النقاط والخبرة':'Ways to earn points & EXP',
 'التقدم والمكافآت ':'Progress & rewards','أهلاً بك في ZAIN7 HUB!':'Welcome to ZAIN7 HUB!',
 'مرحباً بعودتك':'Welcome back','الصوت غير موجود لهذا القسم':'No audio is available for this section',
 'تحديثات الموقع':'Site updates','إعدادات الشات':'Chat settings','إعدادات البروفايل ':'Profile settings',
 'التقدم':'Progress','إنجازاتي':'My achievements','ملفي الشخصي ':'My profile','حسابي':'My account',
 'الدخول':'Sign in','تسجيل الدخول':'Sign in','إنشاء حساب':'Create account','البريد الإلكتروني':'Email',
 'كلمة المرور':'Password','نسيت كلمة المرور؟':'Forgot password?','اسم المستخدم':'Username',
 'الاسم المعروض':'Display name','اللغة':'Language','الرجوع':'Back','تم الحفظ':'Saved',
 'لا توجد نتائج':'No results','جارٍ التحميل…':'Loading…','المكافآت':'Rewards','السينيما':'Cinema',
 'الدبلجة':'Dubbing','الاقتراحات':'Suggestions','الأخطاء':'Reports','التقويم':'Calendar',
 'الفرق':'Teams','الإحصائيات':'Statistics','البحث الشامل ':'Search','الملصق':'Sticker',
 'تغيير اللغة':'Change language','الجولة التعليمية':'Guided tour','إصلاح':'Repair',
 'القائمة الجانبية':'Sidebar','المحادثة الخاصة':'Direct message','بحث':'Search',
 'سلسلتك الحالية':'Current streak','الروليت الذهبية متاحة':'Golden roulette is available',
 'السلسلة تحتاج إصلاحاً':'Your streak needs repair','دخول يومي':'Daily check-in',
 'يوم':'day','أيام':'days','يوم متتالٍ':'consecutive days',
 'سلسلتك الحالية {days} يوم':'Current streak: {days} days',
 'حفظ الشرح':'Save explanation','استعادة النص الافتراضي':'Restore default text',
 'إدارة المرشد التعليمي':'Guide administration','تفعيل المرشد والجولة':'Enable guide and tour',
 'نص الشرح':'Explanation','الأمثلة':'Examples',
 'المقاطع الصوتية':'Audio clips','ملاحظات للمدرب · اختياري':'Notes for the instructor · Optional',
 'إيقاف التسجيل':'Stop recording','تم حفظ الوصف':'Bio saved','حفظ الوصف':'Save bio',
 'تغيير صورة الحساب':'Change profile picture',
 'عرض جوائز المستويات':'View level rewards','المستويات وجوائزها':'Levels and rewards',
 'التهنئة بالمستوى':'Level celebration',
 'العودة':'Return','تعديل':'Edit','حذف':'Delete','نشر':'Publish','إضافة':'Add',
 'السعر':'Price','الاسم':'Name','العنوان':'Title','الوصف':'Description','التاريخ':'Date',
 'الحالة':'Status','الكل':'All','متصل الآن':'Online now','غير متصل':'Offline',
 'التعليقات':'Comments','الرد':'Reply','إرسال الصوت':'Send audio','إرسال الصورة':'Send image',
 'الرد على الرسالة':'Reply to message','نسخ':'Copy','تعديل الرسالة':'Edit message',
 'حذف الرسالة':'Delete message','إنشاء ملصق':'Create sticker','الملصقات الخاصة بي':'My stickers',
 'المنتجات':'Products','شراء الآن':'Buy now','تأكيد الشراء':'Confirm purchase',
 'إعدادات الحساب':'Account settings','حفظ التغييرات':'Save changes','تسجيل الخروج':'Sign out',
 'الإشعارات العامة':'General notifications','إشعارات الأكاديمية':'Academy notifications',
 'الدروس والواجبات':'Lessons and homework','الواجبات بانتظار التقييم':'Homework awaiting review',
 'درس جديد':'New lesson','قبول':'Accept','رفض':'Reject','إعادة المحاولة':'Try again',
 'الصفحة الرئيسية':'Home','لوحة الإدارة':'Admin dashboard','المسار':'Track',
 'النتيجة':'Result','الفائز':'Winner','ابدأ اللعب':'Start playing','إنشاء غرفة':'Create room',
 'الانضمام':'Join','المحاولات':'Attempts','المحاولة':'Attempt','الحد اليومي':'Daily limit',
 'متاح':'Available','مقفل':'Locked','مبروك':'Congratulations','الجوائز المحتملة':'Possible rewards'
};
let locale:Locale='ar';
const listeners=new Set<()=>void>();
export function setLocale(next:Locale){
 locale=next;
 if(typeof window!=='undefined'){
  try{localStorage.setItem('hub-language',next);}catch{}
  document.documentElement.lang=next;document.documentElement.dir=next==='ar'?'rtl':'ltr';
 }
 listeners.forEach(fn=>fn());
}
export function initLocale(){try{setLocale(localStorage.getItem('hub-language')==='en'?'en':'ar');}catch{setLocale('ar');}}
const subscribe=(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};};
export function translate(text:string,lang:Locale){return lang==='en'?(english[text]||extraEnglish[text]||messagesEnglish[text]||text):text;}
export function useI18n(){
 const lang=useSyncExternalStore(subscribe,()=>locale,()=> 'ar' as Locale);
 return {lang,t:(text:string)=>translate(text,lang)};
}
