begin;
-- رفع صوت المرشد حتى 10 MiB مع الاحتفاظ بإعدادات التخزين الحالية.
update storage.buckets set file_size_limit=10485760,
 allowed_mime_types=case when allowed_mime_types is null then null else
 array(select distinct unnest(allowed_mime_types || array['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/webm','audio/aac'])) end
 where id='ui-sounds';
-- استخدام مخزن صوت السيرة الحالي مع دعم الصيغ الشائعة.
update storage.buckets set allowed_mime_types=case when allowed_mime_types is null then null else
 array(select distinct unnest(allowed_mime_types || array['audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/mp4','audio/ogg','audio/webm'])) end
 where id='chat';
commit;
