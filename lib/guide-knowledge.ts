export type GuideTopic={path:string;title:string;keywords:string;explain:string};
const englishKeywords:Record<string,string>={
 '/earnings':'points point earn earning exp experience rewards balance',
 '/profile':'profile account avatar photo bio settings frame',
 '/academy':'academy lessons lesson homework learning study certificate',
 '/chat':'chat messages rooms stickers direct message',
 '/store':'store shop buy products discount frames',
 '/leaderboard':'leaderboard rankings ranking top leaders',
 '/arcade':'arcade games game wheel boxes roulette',
 '/cinema':'cinema watch stream video youtube',
 '/dubbing':'dubbing voice recording',
 '/progress':'progress rewards level achievements',
 '/tasks':'tasks task missions',
 '/challenge':'challenge challenges quiz questions',
 '/ideas':'ideas suggestions bugs reports problems',
 '/calendar':'calendar events schedule',
 '/activity':'activity statistics stats',
 '/teams':'teams team competitions',
 '/search':'search find',
 '/notifications':'notifications alerts',
 '/about':'updates version release about'
};
export const guideTopics:GuideTopic[]=[
 {path:'/earnings',title:'طرق جمع النقاط والخبرة',keywords:'نقاط نقطة النقاط اجمع جمع كسب اكسب ربح اربح مكافآت خبرة الخبرة exp xp رصيد',explain:'في قائمة جمع النقاط والخبرة ترى الأنشطة وحدودها وما تبقى لك. تشمل الطرق الدخول اليومي وسلسلة الدخول، الدردشة، واجبات الأكاديمية، مهام الموقع، التحديات والمسابقات، الدبلجة، وعجلة الحظ. قد تصلك نقاط من التبرعات وجوائز المستوى والإدارة. تختلف المكافآت والشروط حسب إعدادات الموقع.'},
 {path:'/profile',title:'البروفايل',keywords:'ملفي ملف بروفايل حساب صورة خلفية سيرة صوت اطار القاب اعدادات',explain:'في بروفايلك اضغط ترس الإعدادات لتغيير الصورة والوصف وصوت السيرة والخلفية والألقاب والإطارات.'},
 {path:'/academy',title:'الأكاديمية',keywords:'اكاديمية درس دروس واجب واجبات تعلم دراسة شهادة',explain:'افتح درساً متاحاً واقرأه ثم أرسل واجبه للمراجعة. يفتح الدرس التالي بعد قبول الواجب السابق.'},
 {path:'/chat',title:'الدردشة',keywords:'دردشة شات رسائل غرفة غرف محادثة خاص منشن ملصقات ستيكر',explain:'اختر غرفة للمحادثة. اضغط مطولاً على رسالة للرد أو التفاعل، واضغط صورة عضو لفتح بروفايله.'},
 {path:'/store',title:'المتجر',keywords:'متجر شراء اشتري منتجات بيع خصم اطارات',explain:'افتح بطاقة المنتج لعرض السعر والتفاصيل قبل الشراء. جهّز مشترياتك من إعدادات البروفايل.'},
 {path:'/leaderboard',title:'المتصدرون',keywords:'متصدرين متصدرون ترتيب تصنيف الاوائل منافسة',explain:'بدّل بين تبويبات الترتيب لمشاهدة التفاعل والأكاديمية والأرصدة والإنفاق.'},
 {path:'/arcade',title:'قسم الترفيه',keywords:'العاب لعبة ترفيه صناديق صناديق الحظ عجلة عجله روليت',explain:'من قسم الترفيه اختر لعبة أو عجلة الحظ أو صناديق الحظ. راجع التكلفة والجوائز قبل اللعب.'},
 {path:'/cinema',title:'السينيما',keywords:'سينما سينيما بث مشاهدة فيديو عرض يوتيوب',explain:'ادخل العرض النشط للمشاهدة مع الأعضاء. يمكنك متابعة العرض في الشاشة المصغرة عند التنقل، ويبدأ الاستضافة من المستوى المطلوب.'},
 {path:'/dubbing',title:'الدبلجة',keywords:'دبلجة صوت تسجيل اداء صوتي',explain:'اختر مادة متاحة في غرفة الدبلجة، وسجل مشاركتك واستمع إليها قبل إرسالها للمراجعة.'},
 {path:'/progress',title:'التقدم والمكافآت',keywords:'تقدم مكافآت جوائز مستوى لفل انجازات',explain:'تابع تقدمك ومكافآتك من هذه الصفحة، وافتح تفاصيل النشاط لمعرفة ما يمكنك إكماله.'},
 {path:'/tasks',title:'المهام',keywords:'مهام مهمة انجاز اكمل',explain:'راجع شروط المهمة المتاحة واتبع خطواتها، ثم استلم جائزتك عند إكمالها.'},
 {path:'/challenge',title:'التحدي',keywords:'تحدي تحديات اسئلة سؤال',explain:'اقرأ السؤال والخيارات بعناية ثم أرسل الإجابة من صفحة التحدي.'},
 {path:'/ideas',title:'الاقتراحات والأخطاء',keywords:'اقتراح اقتراحات خطا اخطاء بلاغ مشكلة تحسين',explain:'اختر اقتراحاً أو بلاغ مشكلة واكتب التفاصيل لتتمكن الإدارة من مراجعته.'},
 {path:'/calendar',title:'التقويم',keywords:'تقويم فعاليات موعد مواعيد حدث',explain:'افتح الفعالية في التقويم لمعرفة موعدها وتفاصيلها.'},
 {path:'/activity',title:'إحصائياتي',keywords:'احصائيات نشاط احصائيتي احصائيات نشاطي',explain:'راجع ملخص نشاطك خلال الأيام الماضية لمتابعة التعلم والنقاط والخبرة.'},
 {path:'/teams',title:'الفرق',keywords:'فريق فرق منافسات تعلم جماعي',explain:'استعرض الفرق والمنافسات التعليمية وتابع تفاصيل المشاركة.'},
 {path:'/search',title:'البحث',keywords:'بحث ابحث ابحث عن ايجاد',explain:'اكتب اسم عضو أو درس أو منتج أو غرفة عامة في البحث الشامل.'},
 {path:'/notifications',title:'الإشعارات',keywords:'اشعار اشعارات تنبيه تنبيهات',explain:'افتح مركز الإشعارات لمراجعة التنبيهات العامة وتنبيهات الأكاديمية.'},
 {path:'/about',title:'تحديثات الموقع',keywords:'تحديث تحديثات اصدار نسخة ver معلومات الموقع',explain:'تجد هنا سجل إصدارات الموقع والميزات الجديدة.'}
];
export function normalizeGuideText(s:string){
 return s.toLowerCase().replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
export function matchGuideTopics(query:string):GuideTopic[]{
 const token=(w:string)=>w.replace(/^وال(?=.{2})/,'').replace(/^ال(?=.{2})/,'');
 const q=normalizeGuideText(query),words=q.split(' ').filter(w=>w.length>1&&!['كيف','ما','هو','هي','عن','من','في','لي','اريد','الى','الي','ابحث','بحث','اسم'].includes(w)).map(token);
 if(!words.length)return [];
 const scored=guideTopics.map(t=>{
  const keys=normalizeGuideText(t.title+' '+t.keywords+' '+(englishKeywords[t.path]||'')).split(' ').map(token);
  const score=words.reduce((n,w)=>n+(keys.includes(w)?3:keys.some(k=>k.length>=3&&w.length>=3&&(k.startsWith(w)||w.startsWith(k)))?1:0),0);
  return {t,score};
 });
 return scored.filter(x=>x.score>0).sort((a,b)=>b.score-a.score).map(x=>x.t);
}
export type CommunityHit={kind:string;id:string;title:string;subtitle:string;href:string};
