import { guideTopics } from './guide-knowledge';
import { supabase } from './supabase/client';
import { guideEnglish } from './guide-english';
import type { Locale } from './i18n';
export type GuideContent={explain:string;examples:string};
export const guideSections=[{path:'/',title:'الرئيسية',explain:'من الرئيسية تصل إلى أقسام المجتمع وتتابع تقدمك.',keywords:''},
 {path:'/general',title:'صوت المرشد العام',explain:'أنا مرشد ZAIN7 HUB. اسألني عن الموقع أو القسم الذي تبحث عنه.',keywords:''},
 {path:'/boxes',title:'صناديق الحظ',explain:'افتح صناديق الحظ من قسم الترفيه وراجع التكلفة والجوائز المحتملة.',keywords:''},
 {path:'/wheel',title:'عجلة الحظ',explain:'راجع المحاولات والتكلفة قبل تدوير العجلة. تظهر الجائزة بعد انتهاء الدوران.',keywords:''},
 {path:'/premium',title:'العضوية المميزة',explain:'راجع مدة العضوية المميزة وتكلفتها والمزايا المتاحة قبل الاشتراك.',keywords:''},
 ...guideTopics,{path:'/intro',title:'التعريف بالمرشد',explain:'أنا مرشد ZAIN7 HUB. أشرح لك الأقسام وأساعدك في البحث. اضغطني مرة لفتح المحادثة، أو مرتين للتعريف بي. اكتب «نقاط» لمعرفة طرق جمعها.',keywords:''}];
export const guideKey=(path:string)=>path==='/'?'home':path.slice(1).replace(/\//g,'_');
export const guideAudioKey=(path:string)=>path==='/'?'guide_audio':path==='/intro'?'guide_audio_intro':'guide_audio_'+guideKey(path);
const examples:Record<string,string>={
 '/intro':'جرّب كتابة «كيف أجمع نقاط؟» أو افتح قسماً واضغط «اشرح هذا القسم».',
 '/':'افتح الأكاديمية لقراءة درس، أو اكتب «نقاط» لمعرفة طرق جمعها.',
 '/profile':'لتغيير صورتك، افتح ملفي ثم اضغط ترس الإعدادات.',
 '/academy':'افتح الدرس الأول، اقرأه ثم أرسل إجابة الواجب للمراجعة.',
 '/chat':'اختر غرفة، ثم اضغط مطولاً على رسالة واختر الرد.',
 '/earnings':'راجع صف الدردشة لمعرفة الحد اليومي وما جمعته منه.',
 '/store':'افتح منتجاً لعرض سعره قبل الشراء.',
 '/cinema':'اضغط × لإيقاف مشاهدتك، ثم اختر العودة للمشاهدة إذا أردت.',
 '/arcade':'افتح عجلة الحظ لمراجعة المحاولات المتاحة.'
};
export function defaultGuideContent(path:string,lang:Locale='ar'):GuideContent{
 if(lang==='en'){
  const entry=guideEnglish[path];
  return {explain:entry?.[0]||'Open items in this section to view their details and options.',
   examples:entry?.[1]||'Select an item on the page to see its details.'};
 }
 const section=guideSections.find(t=>t.path===path);
 return {explain:section?.explain||'افتح عناصر هذا القسم لعرض تفاصيلها وخياراتها.',examples:examples[path]||'اختر أحد العناصر الظاهرة في الصفحة لعرض تفاصيله.'};
}
export async function getGuideContent(path:string,lang:Locale='ar'):Promise<GuideContent>{
 const fallback=defaultGuideContent(path);
 const {data}=await supabase().from('settings').select('value').eq('key','guide_content_'+guideKey(path)).maybeSingle();
 const value=data?.value as Partial<GuideContent>|undefined;
 const localized=defaultGuideContent(path,lang);
 return {explain:typeof value?.explain==='string'&&value.explain&&value.explain!==fallback.explain?value.explain:localized.explain,
  examples:typeof value?.examples==='string'&&value.examples!==fallback.examples?value.examples:localized.examples};
}
