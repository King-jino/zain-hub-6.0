# تحديث: المتابعة + الزيارات + الشات

## 1) قاعدة البيانات (Supabase ← SQL Editor، كل ملف في استعلام جديد وبالترتيب)
1. `supabase/migrations/0003_social_chat.sql`
2. `supabase/migrations/0004_chat_storage_realtime.sql`

لا تُعد تنفيذ 0001 و0002.

## 2) الكود (GitHub)
ارفع الملفات بنفس مساراتها (يستبدل الموجود):
- جديد: `app/(app)/chat/page.tsx`، `app/(app)/admin/chat/page.tsx`، `components/FollowList.tsx`، ملفا SQL أعلاه
- معدَّل: `app/(app)/u/[username]/page.tsx`، `app/(app)/profile/page.tsx`، `app/(app)/notifications/page.tsx`،
  `app/(app)/admin/layout.tsx`، `components/Shell.tsx`، `lib/util.ts`، `README.md`، `tests/db.test.mjs`

سيعيد Vercel النشر تلقائياً.

## 3) اختبر
- افتح ملف مستخدم آخر ← «متابعة».
- افتح «الدردشة» وأرسل رسالة (وجرّب صورة).
- حسابك المدير يرى زر الإدارة ← «الشات» لإدارة الغرف والبلاغات.
