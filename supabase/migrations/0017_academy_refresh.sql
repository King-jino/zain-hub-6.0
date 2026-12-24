-- Academy sequencing, private submissions, lesson media and earning limits.
begin;
alter table public.lessons add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.homework
  add column if not exists storage_bucket text not null default 'homework',
  add column if not exists media_kind text not null default 'audio';

create or replace function public.can_study() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists(select 1 from public.profiles where id=auth.uid() and not banned)
$$;

create or replace function public.lesson_open(p_lesson uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_study() and exists (
    select 1 from public.lessons l where l.id=p_lesson and l.published and
    (public.is_admin() or not exists (
      select 1 from public.lessons x where x.track=l.track and x.published
      and (x.position,x.id)<(l.position,l.id)
      and not exists (select 1 from public.homework h where h.lesson_id=x.id and h.user_id=auth.uid() and h.status='accepted')
    ))
  )
$$;

create or replace function public.get_academy() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_study() then raise exception 'تُفتح الأكاديمية عند Level 5'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',l.id,'track',l.track,'title',l.title,'exp',l.exp,'points',l.points,
    'open',o.open,'body',case when o.open then l.body end,
    'media_url',case when o.open then l.media_url end,'task',case when o.open then l.task end,
    'attachments',case when o.open then l.attachments else '[]'::jsonb end,
    'status',h.status,'stars',h.stars,'feedback',h.feedback
  ) order by l.track,l.position,l.id)
  from public.lessons l cross join lateral (select public.lesson_open(l.id) as open) o
  left join public.homework h on h.lesson_id=l.id and h.user_id=auth.uid()
  where l.published), '[]'::jsonb);
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('academy-submissions','academy-submissions',false,52428800,
   array['audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav','video/mp4','video/webm','video/quicktime']),
  ('academy-media','academy-media',false,52428800,
   array['image/jpeg','image/png','image/webp','image/gif','audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav'])
on conflict(id) do nothing;
drop policy if exists academy_submission_upload on storage.objects;
create policy academy_submission_upload on storage.objects for insert to authenticated with check (
  bucket_id='academy-submissions' and (storage.foldername(name))[1]=auth.uid()::text and public.can_study()
);
drop policy if exists academy_submission_read on storage.objects;
create policy academy_submission_read on storage.objects for select to authenticated using (
  bucket_id='academy-submissions' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin())
);
drop policy if exists academy_media_admin on storage.objects;
create policy academy_media_admin on storage.objects for insert to authenticated with check (
  bucket_id='academy-media' and public.is_admin()
);
create or replace function public.academy_media_access(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.lessons l cross join lateral jsonb_array_elements(l.attachments) a
    where a->>'path'=p_name and public.lesson_open(l.id)
  )
$$;
revoke all on function public.academy_media_access(text) from public,anon;
grant execute on function public.academy_media_access(text) to authenticated;
drop policy if exists academy_media_read on storage.objects;
create policy academy_media_read on storage.objects for select to authenticated using (
  bucket_id='academy-media' and public.academy_media_access(name)
);

create or replace function public.submit_academy_file(p_lesson uuid,p_path text,p_kind text,p_offset integer default 0)
returns void language plpgsql security definer set search_path = public as $$
declare meta jsonb; mime text; bytes bigint;
begin
  if not public.lesson_open(p_lesson) or auth.uid() is null
    or split_part(coalesce(p_path,''),'/',1)<>auth.uid()::text
    or p_kind is null or p_kind not in ('audio','video') then raise exception 'ملف أو درس غير صالح'; end if;
  select metadata into meta from storage.objects where bucket_id='academy-submissions' and name=p_path;
  mime := lower(split_part(coalesce(meta->>'mimetype',''),';',1));
  bytes := coalesce((meta->>'size')::bigint,0);
  if meta is null or bytes<=0 or bytes>52428800 or
    (p_kind='audio' and mime not in ('audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav')) or
    (p_kind='video' and mime not in ('video/mp4','video/webm','video/quicktime'))
  then raise exception 'نوع الملف أو حجمه غير صالح'; end if;
  if p_kind='audio' and exists(select 1 from public.lessons where id=p_lesson and video_url is not null and music_url is not null) then
    perform public.submit_dubbing(p_lesson,p_path,p_offset);
  else
    perform public.submit_homework(p_lesson,p_path,null);
  end if;
  update public.homework set storage_bucket='academy-submissions',media_kind=p_kind
    where lesson_id=p_lesson and user_id=auth.uid();
end $$;
revoke all on function public.submit_academy_file(uuid,text,text,integer) from public,anon;
grant execute on function public.submit_academy_file(uuid,text,text,integer) to authenticated;

create or replace function public.earning_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid(); pc jsonb; ec jsonb; rules jsonb; amounts jsonb; result jsonb;
begin
  if u is null then raise exception 'غير مصرح'; end if;
  select value into pc from public.settings where key='daily_caps';
  select value into ec from public.settings where key='exp_caps';
  select value into rules from public.settings where key='exp_rules';
  select value into amounts from public.settings where key='exp';
  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'unit',unit,'used',used,'cap',cap) order by unit,kind),'[]'::jsonb)
  into result from (
    select k as kind,'points' as unit,coalesce((select sum(amount) from public.xp_transactions
      where user_id=u and kind=k and amount>0 and created_at>=public.day_start(public.app_today())),0) as used,
      (pc->>k)::integer as cap from (
        select jsonb_object_keys(coalesce(pc,'{}')) as k
        union select kind from public.xp_transactions where user_id=u and amount>0
          and created_at>=public.day_start(public.app_today())
      ) e
    union all
    select k,'exp',coalesce((select sum(amount) from public.exp_transactions
      where user_id=u and kind=k and created_at>=public.day_start(public.app_today())),0),
      (ec->>k)::integer from (
        select jsonb_object_keys(coalesce(ec,'{}')) as k
        union select jsonb_object_keys(coalesce(amounts,'{}'))
      ) e where coalesce((amounts->>k)::integer,0)>0 or ec ? k
    union all
    select 'shop','exp_week',coalesce((select sum(amount) from public.exp_transactions
      where user_id=u and kind='shop' and created_at>now()-interval '7 days'),0),
      (rules->>'shop_weekly_cap')::integer where rules->>'shop_weekly_cap' is not null
  ) x where unit<>'exp_week' or cap is not null;
  return result;
end $$;
revoke all on function public.earning_status() from public,anon;
grant execute on function public.earning_status() to authenticated;
notify pgrst, 'reload schema';
commit;
