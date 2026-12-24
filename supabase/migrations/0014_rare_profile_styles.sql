-- Rare styles are awarded by administrators after the required level.
create table if not exists public.rare_profile_styles (
  code text primary key,
  name text not null,
  min_level integer not null check (min_level between 1 and 100),
  description text not null
);
insert into public.rare_profile_styles(code, name, min_level, description) values
  ('aurora', 'الشفق النادر', 10, 'هالة سماوية متلألئة'),
  ('amethyst', 'تاج الأرجوان', 25, 'إطار بنفسجي بلمعان ملكي'),
  ('emerald', 'حارس الزمرد', 50, 'هالة زمردية وأضواء خضراء'),
  ('solar', 'الإمبراطور الشمسي', 75, 'إطار ذهبي وهالة شمسية'),
  ('celestial', 'الخلود السماوي', 100, 'هالة متعددة الألوان ونجوم لامعة')
on conflict (code) do nothing;

create table if not exists public.rare_profile_grants (
  user_id uuid not null references public.profiles(id) on delete cascade,
  style_code text not null references public.rare_profile_styles(code),
  granted_by uuid,
  granted_at timestamptz not null default now(),
  primary key (user_id, style_code)
);
alter table public.profiles add column if not exists rare_style text references public.rare_profile_styles(code);
alter table public.rare_profile_styles enable row level security;
alter table public.rare_profile_grants enable row level security;
drop policy if exists rare_styles_read on public.rare_profile_styles;
create policy rare_styles_read on public.rare_profile_styles for select to authenticated using (true);
drop policy if exists rare_grants_read on public.rare_profile_grants;
create policy rare_grants_read on public.rare_profile_grants for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.rare_profile_styles, public.rare_profile_grants from anon, authenticated;
grant select on public.rare_profile_styles, public.rare_profile_grants to authenticated;

create or replace function public.admin_rare_style(p_user uuid, p_style text, p_grant boolean)
returns void language plpgsql security definer set search_path = public as $$
declare required_level integer; member_level integer; style_name text;
begin
  perform public._require_admin();
  if p_grant is null then raise exception 'طلب غير صالح'; end if;
  select min_level, name into required_level, style_name from public.rare_profile_styles where code = p_style;
  if not found then raise exception 'التخصيص غير موجود'; end if;
  select level into member_level from public.profiles where id = p_user and not banned for update;
  if not found then raise exception 'العضو غير متاح'; end if;
  if p_grant then
    if member_level < required_level then raise exception 'المستوى المطلوب %', required_level; end if;
    insert into public.rare_profile_grants(user_id, style_code, granted_by)
      values (p_user, p_style, auth.uid()) on conflict do nothing;
    if not found then return; end if;
    perform public.notify(p_user, 'achievement', 'تخصيص نادر جديد', style_name || ' متاح في إعدادات البروفايل', '/profile');
  else
    delete from public.rare_profile_grants where user_id = p_user and style_code = p_style;
    update public.profiles set rare_style = null where id = p_user and rare_style = p_style;
  end if;
  insert into public.audit_log(actor, action, target, details)
    values (auth.uid(), case when p_grant then 'grant_rare_style' else 'revoke_rare_style' end,
      p_user::text, jsonb_build_object('style', p_style));
end $$;

create or replace function public.equip_rare_style(p_style text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); member_level integer;
begin
  select level into member_level from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'غير مصرح'; end if;
  if p_style is not null and not exists (
    select 1 from public.rare_profile_grants g join public.rare_profile_styles s on s.code = g.style_code
    where g.user_id = uid and g.style_code = p_style and s.min_level <= member_level
  ) then raise exception 'التخصيص غير متاح'; end if;
  update public.profiles set rare_style = p_style where id = uid;
end $$;

create or replace function public.clear_rare_style_below_level()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.rare_style is not null and exists (
    select 1 from public.rare_profile_styles where code = new.rare_style and min_level > new.level
  ) then new.rare_style := null; end if;
  return new;
end $$;
drop trigger if exists clear_rare_style_level on public.profiles;
create trigger clear_rare_style_level before update of level on public.profiles
  for each row execute function public.clear_rare_style_below_level();

create or replace function public.get_profile_showcase(p_username text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare base jsonb; p public.profiles%rowtype;
begin
  base := public.get_public_profile(p_username);
  if base is null then return null; end if;
  select * into p from public.profiles where id = (base->>'id')::uuid;
  return base || jsonb_build_object('role', p.role, 'exp', p.exp, 'xp_balance', p.xp_balance,
    'profile_background', p.profile_background, 'display_titles', p.display_titles, 'rare_style', p.rare_style);
end $$;
revoke all on function public.admin_rare_style(uuid,text,boolean), public.equip_rare_style(text),
  public.clear_rare_style_below_level() from public, anon, authenticated;
grant execute on function public.admin_rare_style(uuid,text,boolean), public.equip_rare_style(text) to authenticated;
