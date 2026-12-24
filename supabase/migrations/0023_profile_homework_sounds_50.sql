-- 5.0: profile biographies, multiple homework recordings, and configurable UI sounds.
begin;
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles drop constraint if exists profiles_bio_length;
alter table public.profiles add constraint profiles_bio_length check (char_length(bio)<=160);
create or replace function public.save_profile_bio(p_bio text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or char_length(coalesce(p_bio,''))>160 then raise exception 'الوصف غير صالح'; end if;
  update profiles set bio=trim(coalesce(p_bio,'')) where id=auth.uid() and not banned;
  if not found then raise exception 'غير مصرح'; end if;
end $$;
create or replace function public.get_profile_showcase(p_username text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare base jsonb; p public.profiles%rowtype;
begin
  base:=public.get_public_profile(p_username);
  if base is null then return null; end if;
  select * into p from profiles where id=(base->>'id')::uuid;
  return base || jsonb_build_object('role',p.role,'exp',p.exp,'xp_balance',p.xp_balance,
    'profile_background',p.profile_background,'display_titles',p.display_titles,'rare_style',p.rare_style,
    'cosmetic_theme',p.cosmetic_theme,'cosmetic_frame',p.cosmetic_frame,'bio',p.bio);
end $$;
revoke all on function public.save_profile_bio(text),public.get_profile_showcase(text) from public,anon;
grant execute on function public.save_profile_bio(text),public.get_profile_showcase(text) to authenticated;

create table if not exists public.homework_media (
  homework_id uuid not null references public.homework(id) on delete cascade,
  position integer not null check(position between 1 and 5),
  path text not null, kind text not null check(kind in ('audio','video')),
  primary key(homework_id,position), unique(homework_id,path)
);
alter table public.homework_media enable row level security;
revoke all on public.homework_media from anon,authenticated;
grant select on public.homework_media to authenticated;
drop policy if exists homework_media_read on public.homework_media;
create policy homework_media_read on public.homework_media for select to authenticated using (
  exists(select 1 from public.homework h where h.id=homework_id and (h.user_id=auth.uid() or public.is_admin()))
);
create or replace function public.submit_academy_files(p_lesson uuid,p_paths text[],p_kinds text[],p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); i integer; meta jsonb; mime text; bytes bigint; hid uuid;
begin
  if u is null or not public.can_study() or not public.lesson_open(p_lesson)
    or coalesce(cardinality(p_paths),0) not between 1 and 5
    or cardinality(p_paths) is distinct from cardinality(p_kinds)
    or (select count(distinct x) from unnest(p_paths) x)<>cardinality(p_paths)
    or (select count(*) from unnest(p_kinds) x where x='audio')>4
    or (select count(*) from unnest(p_kinds) x where x='video')>1
    or char_length(coalesce(p_note,''))>500 then raise exception 'بيانات التسليم غير صالحة'; end if;
  for i in 1..cardinality(p_paths) loop
    if p_paths[i] is null or split_part(p_paths[i],'/',1)<>u::text or p_kinds[i] is null
      or p_kinds[i] not in ('audio','video') then raise exception 'ملف غير صالح'; end if;
    select metadata into meta from storage.objects where bucket_id='academy-submissions' and name=p_paths[i];
    mime:=lower(split_part(coalesce(meta->>'mimetype',''),';',1));
    bytes:=coalesce((meta->>'size')::bigint,0);
    if meta is null or bytes not between 1 and 52428800
      or (p_kinds[i]='audio' and mime not in ('audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav'))
      or (p_kinds[i]='video' and mime not in ('video/mp4','video/webm','video/quicktime'))
      then raise exception 'نوع الملف أو حجمه غير صالح'; end if;
  end loop;
  perform public.submit_homework(p_lesson,p_paths[1],p_note);
  update homework set storage_bucket='academy-submissions',media_kind=p_kinds[1]
    where lesson_id=p_lesson and user_id=u returning id into hid;
  delete from homework_media where homework_id=hid;
  for i in 1..cardinality(p_paths) loop
    insert into homework_media values(hid,i,p_paths[i],p_kinds[i]);
  end loop;
end $$;
revoke all on function public.submit_academy_files(uuid,text[],text[],text) from public,anon;
grant execute on function public.submit_academy_files(uuid,text[],text[],text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ui-sounds','ui-sounds',true,1048576,array['audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/webm'])
on conflict(id) do nothing;
create table if not exists public.ui_sound_assets (
  kind text primary key check(kind in ('click','purchase','spend','notification','message','success','error')),
  path text not null, updated_at timestamptz not null default now()
);
alter table public.ui_sound_assets enable row level security;
revoke all on public.ui_sound_assets from anon,authenticated;
grant select,insert,update,delete on public.ui_sound_assets to authenticated;
drop policy if exists ui_sounds_read on public.ui_sound_assets;
create policy ui_sounds_read on public.ui_sound_assets for select to authenticated using(true);
drop policy if exists ui_sounds_admin on public.ui_sound_assets;
create policy ui_sounds_admin on public.ui_sound_assets for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists ui_sound_storage_admin on storage.objects;
create policy ui_sound_storage_admin on storage.objects for all to authenticated
  using(bucket_id='ui-sounds' and public.is_admin()) with check(bucket_id='ui-sounds' and public.is_admin());
notify pgrst,'reload schema';
commit;
