-- 0009: الأكاديمية (دروس وواجبات) تُفتح عند Level 5
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  track text not null, position int not null default 1, title text not null,
  body text, media_url text check (media_url is null or media_url ~ '^https://'), task text not null,
  exp int not null default 30 check (exp >= 0), points int not null default 10 check (points >= 0),
  published boolean not null default true
);
create table if not exists public.homework (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  audio_path text not null, note text,
  status text not null default 'pending' check (status in ('pending','accepted','redo')),
  stars int check (stars between 1 and 5), feedback text,
  created_at timestamptz not null default now(),
  unique (lesson_id, user_id)
);
alter table public.lessons enable row level security;
alter table public.homework enable row level security;
drop policy if exists lessons_admin on public.lessons;
create policy lessons_admin on public.lessons for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists homework_read on public.homework;
create policy homework_read on public.homework for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.lessons, public.homework from anon, authenticated;
grant select, insert, update, delete on public.lessons to authenticated;
grant select on public.homework to authenticated;

create or replace function public.can_study() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.profiles where id = auth.uid() and level >= 5 and not banned) $$;

-- الدرس يُفتح بعد قبول كل الدروس السابقة في المسار
create or replace function public.lesson_open(p_lesson uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.can_study() and exists (select 1 from public.lessons l where l.id = p_lesson and l.published and (public.is_admin() or not exists (
    select 1 from public.lessons x where x.track = l.track and x.published and x.position < l.position
      and not exists (select 1 from public.homework h where h.lesson_id = x.id and h.user_id = auth.uid() and h.status = 'accepted')))) $$;

create or replace function public.get_academy() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_study() then raise exception 'تُفتح الأكاديمية عند Level 5'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'track', l.track, 'title', l.title, 'exp', l.exp, 'points', l.points,
      'open', o.open, 'body', case when o.open then l.body end, 'media_url', case when o.open then l.media_url end, 'task', case when o.open then l.task end,
      'status', h.status, 'stars', h.stars, 'feedback', h.feedback) order by l.track, l.position)
    from public.lessons l
    cross join lateral (select public.lesson_open(l.id) as open) o
    left join public.homework h on h.lesson_id = l.id and h.user_id = auth.uid()
    where l.published), '[]'::jsonb);
end $$;

create or replace function public.submit_homework(p_lesson uuid, p_path text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare n int; a record;
begin
  if not public.lesson_open(p_lesson) then raise exception 'هذا الدرس مقفل'; end if;
  if p_path not like auth.uid()::text || '/%' then raise exception 'ملف غير صالح'; end if;
  insert into public.homework(lesson_id, user_id, audio_path, note) values (p_lesson, auth.uid(), p_path, left(p_note, 500))
  on conflict (lesson_id, user_id) do update set audio_path = excluded.audio_path, note = excluded.note, status = 'pending', stars = null, feedback = null, created_at = now()
    where homework.status <> 'accepted';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'قُبل واجب هذا الدرس مسبقاً'; end if;
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, 'task', 'واجب جديد بانتظار التقييم', null, '/admin/academy');
  end loop;
end $$;

create or replace function public.review_homework(p_id uuid, p_accept boolean, p_stars int, p_feedback text default null) returns void language plpgsql security definer set search_path = public as $$
declare h public.homework%rowtype; l public.lessons%rowtype; k text;
begin
  perform public._require_admin();
  select * into h from public.homework where id = p_id for update;
  if not found or h.status <> 'pending' then raise exception 'الواجب غير موجود أو قُيّم مسبقاً'; end if;
  select * into l from public.lessons where id = h.lesson_id;
  update public.homework set status = case when p_accept then 'accepted' else 'redo' end, stars = p_stars, feedback = p_feedback where id = p_id;
  if p_accept and exists (select 1 from public.profiles where id = h.user_id and not banned) then
    k := 'hw:' || h.lesson_id || ':' || h.user_id;
    if l.points > 0 then perform public.ledger(h.user_id, l.points, 'homework', 'واجب: ' || l.title, null, null, k, auth.uid(), true, false); end if;
    perform public.add_exp(h.user_id, l.exp, 'homework', k);
  end if;
  perform public.notify(h.user_id, 'task', case when p_accept then 'قُبل واجبك ✅' else 'أعد المحاولة في واجبك' end, l.title, '/academy');
end $$;
revoke execute on function public.can_study(), public.lesson_open(uuid), public.get_academy(), public.submit_homework(uuid,text,text), public.review_homework(uuid,boolean,int,text) from public, anon;
grant execute on function public.can_study(), public.get_academy(), public.submit_homework(uuid,text,text), public.review_homework(uuid,boolean,int,text) to authenticated;

-- لقب «تلميذ» عند Level 5 (ويُمنح لمن بلغه سابقاً)
insert into public.level_rewards(level, title) values (5, 'تلميذ')
  on conflict (level) do update set title = 'تلميذ' where coalesce(level_rewards.title,'') = '';
select public.grant_level_rewards(id, level) from public.profiles where level >= 5 and not banned;

-- تخزين التسجيلات (خاص)
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('homework', 'homework', false, 10485760, array['audio/*','video/mp4','video/webm']) on conflict (id) do nothing;
drop policy if exists homework_upload on storage.objects;
create policy homework_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'homework' and (storage.foldername(name))[1] = auth.uid()::text and public.can_study());
drop policy if exists homework_listen on storage.objects;
create policy homework_listen on storage.objects for select to authenticated
  using (bucket_id = 'homework' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
notify pgrst, 'reload schema';
