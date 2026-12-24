-- Profile appearance and publicly visible showcase fields.
alter table public.profiles add column if not exists profile_background text not null default 'ocean'
  check (profile_background in ('ocean','violet','emerald','gold','midnight'));
alter table public.profiles add column if not exists display_titles text[] not null default '{}'
  check (cardinality(display_titles) <= 5);

create or replace function public.save_profile_showcase(p_background text, p_titles text[])
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t text; allowed boolean;
begin
  if uid is null or not exists(select 1 from public.profiles where id = uid and not banned) then
    raise exception 'غير مصرح';
  end if;
  if p_background is null or p_background not in ('ocean','violet','emerald','gold','midnight')
     or p_titles is null or cardinality(p_titles) > 5
     or cardinality(p_titles) <> (select count(distinct x) from unnest(p_titles) x) then
    raise exception 'إعدادات غير صالحة';
  end if;
  foreach t in array p_titles loop
    select exists(select 1 from public.level_claims where user_id = uid and title = t)
      or exists(select 1 from public.user_achievements u join public.achievements a on a.code = u.code
                where u.user_id = uid and a.title = t)
      or exists(select 1 from public.profiles where id = uid and equipped_title = t) into allowed;
    if not allowed then raise exception 'اللقب غير متاح'; end if;
  end loop;
  update public.profiles set profile_background = p_background, display_titles = p_titles where id = uid;
end $$;

create or replace function public.get_profile_showcase(p_username text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare base jsonb; p public.profiles%rowtype;
begin
  base := public.get_public_profile(p_username);
  if base is null then return null; end if;
  select * into p from public.profiles where id = (base->>'id')::uuid;
  return base || jsonb_build_object('role', p.role, 'exp', p.exp, 'xp_balance', p.xp_balance,
    'profile_background', p.profile_background, 'display_titles', p.display_titles);
end $$;
revoke all on function public.save_profile_showcase(text,text[]), public.get_profile_showcase(text) from public, anon;
grant execute on function public.save_profile_showcase(text,text[]), public.get_profile_showcase(text) to authenticated;
