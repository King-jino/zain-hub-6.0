-- ZAIN7 HUB 6.0: discovery, learning progress, personal activity and community calendar
begin;
create table if not exists public.saved_lessons (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  created_at timestamptz not null default now(), primary key(user_id,lesson_id)
);
create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(), title text not null check(char_length(title) between 2 and 100),
  description text not null default '' check(char_length(description)<=1000),
  kind text not null check(kind in ('lesson','contest','community')),
  starts_at timestamptz not null, ends_at timestamptz,
  destination text not null default '/' check(destination in ('/','/academy','/challenge','/chat','/dubbing')),
  created_at timestamptz not null default now(), source text not null default 'manual',
  check(ends_at is null or ends_at>=starts_at)
);
alter table public.saved_lessons enable row level security;
alter table public.community_events enable row level security;
revoke all on public.saved_lessons,public.community_events from anon,authenticated;

create or replace function public.mark_lesson_view(p_lesson uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not public.lesson_open(p_lesson) then raise exception 'الدرس غير متاح'; end if;
  insert into academy_lesson_views(user_id,lesson_id,viewed_at) values(auth.uid(),p_lesson,now())
  on conflict(user_id,lesson_id) do update set viewed_at=excluded.viewed_at;
end $$;
create or replace function public.set_saved_lesson(p_lesson uuid,p_saved boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not public.lesson_open(p_lesson) then raise exception 'الدرس غير متاح'; end if;
  if p_saved then insert into saved_lessons(user_id,lesson_id) values(auth.uid(),p_lesson) on conflict do nothing;
  else delete from saved_lessons where user_id=auth.uid() and lesson_id=p_lesson; end if;
end $$;
create or replace function public.learning_overview() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare u uuid:=auth.uid();
begin
  if u is null or not public.can_study() then raise exception 'غير مصرح'; end if;
  return jsonb_build_object(
    'last_lesson',(select v.lesson_id from academy_lesson_views v join lessons l on l.id=v.lesson_id where v.user_id=u and l.published and lesson_open(l.id)
       order by v.viewed_at desc limit 1),
    'last_title',(select l.title from academy_lesson_views v join lessons l on l.id=v.lesson_id
       where v.user_id=u and l.published and lesson_open(l.id) order by v.viewed_at desc limit 1),
    'next_lesson',(select l.id from lessons l where l.published and lesson_open(l.id)
       and not exists(select 1 from homework h where h.user_id=u and h.lesson_id=l.id and h.status in ('accepted','pending'))
       order by l.track,l.position,l.id limit 1),
    'next_title',(select l.title from lessons l where l.published and lesson_open(l.id)
       and not exists(select 1 from homework h where h.user_id=u and h.lesson_id=l.id and h.status in ('accepted','pending'))
       order by l.track,l.position,l.id limit 1),
    'saved',coalesce((select jsonb_agg(s.lesson_id order by s.created_at desc) from saved_lessons s
       join lessons l on l.id=s.lesson_id where s.user_id=u and l.published and lesson_open(l.id)), '[]'::jsonb)
  );
end $$;
create or replace function public.community_search(p_query text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare q text:=lower(trim(left(coalesce(p_query,''),80)));
begin
  if auth.uid() is null then raise exception 'غير مصرح'; end if;
  if char_length(q)<2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select * from (
      (select 'member' as kind,p.id::text as id,coalesce(nullif(p.display_name,''),p.username) as title,
        p.username as subtitle,'/u/'||p.username as href from profiles p
        where not p.banned and (strpos(lower(p.username),q)>0 or strpos(lower(coalesce(p.display_name,'')),q)>0)
        order by p.username limit 8)
      union all
      (select 'lesson',l.id::text,l.title,l.track,'/academy?lesson='||l.id from lessons l
        where l.published and strpos(lower(l.title||' '||l.track),q)>0 order by l.track,l.position limit 8)
      union all
      (select 'product',p.id::text,p.name,'المتجر','/store?product='||p.id from products p
        where p.active and strpos(lower(p.name),q)>0 order by p.name limit 8)
      union all
      (select 'room',r.id::text,r.name,'غرفة عامة','/chat?room='||r.id from chat_rooms r
        where r.active and r.visibility='public' and not r.is_direct and room_access(r.id)
          and strpos(lower(r.name),q)>0 order by r.name limit 8)
    ) results order by kind,title
  ) x),'[]'::jsonb);
end $$;
create or replace function public.personal_activity() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare u uuid:=auth.uid(); d date:=app_today();
begin
  if u is null then raise exception 'غير مصرح'; end if;
  return jsonb_build_object(
    'days',(select jsonb_agg(jsonb_build_object('day',d-i,'seconds',coalesce(a.seconds,0)) order by d-i)
      from generate_series(0,6) i left join site_activity_days a on a.user_id=u and a.day=d-i),
    'accepted',(select count(*) from homework where user_id=u and status='accepted'),
    'pending',(select count(*) from homework where user_id=u and status='pending'),
    'views',(select count(*) from academy_lesson_views where user_id=u),
    'points',(select coalesce(sum(amount),0) from xp_transactions where user_id=u and amount>0
      and (created_at at time zone app_tz())::date between d-6 and d),
    'exp',(select coalesce(sum(amount),0) from exp_transactions where user_id=u
      and (created_at at time zone app_tz())::date between d-6 and d)
  );
end $$;
create or replace function public.list_community_events() returns setof public.community_events
language sql stable security definer set search_path=public as $$
  select e.* from (
    select id,title,description,kind,starts_at,ends_at,destination,created_at,source from community_events
    union all
    select c.id,'تحدٍ: '||left(c.question,90),'','contest',
      coalesce(c.starts_at,c.active_date::timestamp at time zone app_tz(),c.created_at),
      c.ends_at,'/challenge',c.created_at,'challenge'
    from challenges c where c.active
  ) e where auth.uid() is not null and coalesce(e.ends_at,e.starts_at)>=now()-interval '31 days'
  order by e.starts_at limit 200
$$;
create or replace function public.save_community_event(p_id uuid,p_title text,p_description text,p_kind text,
  p_starts timestamptz,p_ends timestamptz,p_destination text) returns uuid
language plpgsql security definer set search_path=public as $$
declare result uuid;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  if p_id is null then
    insert into community_events(title,description,kind,starts_at,ends_at,destination)
    values(trim(p_title),coalesce(p_description,''),p_kind,p_starts,p_ends,p_destination) returning id into result;
  else
    update community_events set title=trim(p_title),description=coalesce(p_description,''),kind=p_kind,
      starts_at=p_starts,ends_at=p_ends,destination=p_destination where id=p_id returning id into result;
    if result is null then raise exception 'الفعالية غير موجودة'; end if;
  end if;
  return result;
end $$;
create or replace function public.remove_community_event(p_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  delete from community_events where id=p_id;
end $$;
revoke all on function public.set_saved_lesson(uuid,boolean),public.learning_overview(),
  public.community_search(text),public.personal_activity(),public.list_community_events(),
  public.save_community_event(uuid,text,text,text,timestamptz,timestamptz,text),public.remove_community_event(uuid)
  from public,anon;
grant execute on function public.set_saved_lesson(uuid,boolean),public.learning_overview(),
  public.community_search(text),public.personal_activity(),public.list_community_events(),
  public.save_community_event(uuid,text,text,text,timestamptz,timestamptz,text),public.remove_community_event(uuid)
  to authenticated;
commit;
