-- 0010: غرفة الدبلجة + التقييم بالمعايير (بعد 0009)
alter table public.lessons add column if not exists video_url text check (video_url is null or video_url ~ '^https://'),
  add column if not exists music_url text check (music_url is null or music_url ~ '^https://'), add column if not exists script text;
alter table public.homework add column if not exists offset_ms int not null default 0 check (offset_ms between -1000 and 1000), add column if not exists scores jsonb;

create or replace function public.get_dubbing(p_lesson uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.lesson_open(p_lesson) then raise exception 'هذا الدرس مقفل'; end if;
  return (select jsonb_build_object('video_url', l.video_url, 'music_url', l.music_url, 'script', l.script, 'scores', h.scores)
    from public.lessons l left join public.homework h on h.lesson_id = l.id and h.user_id = auth.uid() where l.id = p_lesson);
end $$;

create or replace function public.submit_dubbing(p_lesson uuid, p_path text, p_offset int default 0) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.submit_homework(p_lesson, p_path, null);
  update public.homework set offset_ms = greatest(-1000, least(1000, coalesce(p_offset, 0))), scores = null where lesson_id = p_lesson and user_id = auth.uid();
end $$;

create or replace function public.review_scored(p_id uuid, p_accept boolean, p_pron int, p_feel int, p_sync int, p_feedback text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_pron is null or p_feel is null or p_sync is null or least(p_pron, p_feel, p_sync) < 1 or greatest(p_pron, p_feel, p_sync) > 5 then raise exception 'التقييم من 1 إلى 5'; end if;
  perform public.review_homework(p_id, p_accept, round((p_pron + p_feel + p_sync) / 3.0)::int, p_feedback);
  update public.homework set scores = jsonb_build_object('pron', p_pron, 'feel', p_feel, 'sync', p_sync) where id = p_id;
end $$;
revoke execute on function public.get_dubbing(uuid), public.submit_dubbing(uuid,text,int), public.review_scored(uuid,boolean,int,int,int,text) from public, anon;
grant execute on function public.get_dubbing(uuid), public.submit_dubbing(uuid,text,int), public.review_scored(uuid,boolean,int,int,int,text) to authenticated;

-- ملفات المقاطع: رفعها للمدير فقط
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('dubbing', 'dubbing', true, 31457280, array['video/*','audio/*']) on conflict (id) do nothing;
drop policy if exists dubbing_admin on storage.objects;
create policy dubbing_admin on storage.objects for insert to authenticated with check (bucket_id = 'dubbing' and public.is_admin());
notify pgrst, 'reload schema';
