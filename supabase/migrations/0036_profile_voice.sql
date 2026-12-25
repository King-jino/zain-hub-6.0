begin;
alter table public.profiles add column if not exists bio_audio_path text,
 add column if not exists bio_audio_enabled boolean not null default false;
create or replace function public.save_profile_voice(p_path text,p_enabled boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'غير مصرح'; end if;
 if p_path is not null and (split_part(p_path,'/',1)<>auth.uid()::text or not exists(
  select 1 from storage.objects where bucket_id='chat' and name=p_path
 )) then raise exception 'ملف الصوت غير صالح'; end if;
 update profiles set bio_audio_path=p_path,bio_audio_enabled=coalesce(p_enabled,false) and p_path is not null
 where id=auth.uid() and not banned;
 if not found then raise exception 'الحساب غير متاح'; end if;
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
 'profile_cover_path',p.profile_cover_path,'profile_cover_blur',p.profile_cover_blur,
 'bio_audio_path',p.bio_audio_path,'bio_audio_enabled',p.bio_audio_enabled);
end $$;
revoke all on function public.save_profile_voice(text,boolean) from public,anon;
grant execute on function public.save_profile_voice(text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
