# تحديث: زر وضع الهاتف/الكمبيوتر + إصلاح المتابعة

## أولاً: إصلاح زر المتابعة (في Supabase ← SQL Editor ← استعلام جديد)
```sql
notify pgrst, 'reload schema';
```
ثم حدّث صفحة الموقع. (السبب الأشهر: واجهة Supabase لم تتعرف بعد على دالة toggle_follow الجديدة.)
وللتأكد أن ملف 0003 نُفِّذ فعلاً:
```sql
select proname from pg_proc where proname in ('toggle_follow','get_follow_list','send_message');
```
يجب أن تظهر 3 أسطر. إن لم تظهر فنفّذ `0003_social_chat.sql` ثم `0004_chat_storage_realtime.sql`.

## ثانياً: زر الهاتف/الكمبيوتر (كود فقط)
ارفع إلى GitHub بنفس المسارات:
- جديد: `components/ViewToggle.tsx`
- معدَّل: `app/globals.css`، `app/layout.tsx`، `components/Shell.tsx`، `lib/util.ts`، ملفا SQL (لإضافة سطر إعادة التحميل)
