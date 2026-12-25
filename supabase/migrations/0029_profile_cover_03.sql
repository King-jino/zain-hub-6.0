-- Profile cover and blur for the 03 layout
begin;
alter table public.profiles
  add column if not exists profile_cover_path text,
  add column if not exists profile_cover_blur integer not null default 0 check(profile_cover_blur between 0 and 24);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('profile-covers','profile-covers',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
drop policy if exists profile_cover_upload on storage.objects;
create policy profile_cover_upload on storage.objects for insert to authenticated
  with check(bucket_id='profile-covers' and (storage.foldername(name))[1]=auth.uid()::text);
create or replace function public.save_profile_cover(p_path text,p_blur integer) returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or p_blur is null or p_blur not between 0 and 24 then raise exception 'إعدادات غير صالحة'; end if;
  if p_path is not null and (split_part(p_path,'/',1)<>auth.uid()::text or not exists(
    select 1 from storage.objects where bucket_id='profile-covers' and name=p_path
  )) then raise exception 'الخلفية غير صالحة'; end if;
  update profiles set profile_cover_path=p_path,profile_cover_blur=p_blur where id=auth.uid() and not banned;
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
    'cosmetic_theme',p.cosmetic_theme,'cosmetic_frame',p.cosmetic_frame,'bio',p.bio,
    'profile_cover_path',p.profile_cover_path,'profile_cover_blur',p.profile_cover_blur);
end $$;
revoke all on function public.save_profile_cover(text,integer) from public,anon;
grant execute on function public.save_profile_cover(text,integer) to authenticated;
commit;
