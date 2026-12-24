-- ZAIN7 HUB 4.6: daily visible site time and premium earnings display
begin;
create table if not exists public.site_activity_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null, seconds integer not null default 0 check(seconds >= 0),
  primary key(user_id,day)
);
create table if not exists public.site_activity_sessions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null, last_ping timestamptz not null, primary key(user_id,session_id)
);
create table if not exists public.site_activity_clock (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  credited_at timestamptz not null
);
alter table public.site_activity_days enable row level security;
alter table public.site_activity_sessions enable row level security;
alter table public.site_activity_clock enable row level security;
revoke all on public.site_activity_days,public.site_activity_sessions,public.site_activity_clock from anon,authenticated;

create or replace function public.track_site_time(p_session uuid,p_active boolean default true)
returns integer language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); ts timestamptz:=clock_timestamp(); prev timestamptz;
  credited timestamptz; start_at timestamptz; boundary timestamptz; n integer; first_n integer; total integer;
begin
  if u is null or p_session is null then raise exception 'غير مصرح'; end if;
  perform 1 from profiles where id=u and not banned for update;
  if not found then raise exception 'غير مصرح'; end if;
  if not coalesce(p_active,false) then
    delete from site_activity_sessions where user_id=u and session_id=p_session;
  else
    select last_ping into prev from site_activity_sessions where user_id=u and session_id=p_session;
    select credited_at into credited from site_activity_clock where user_id=u;
    if prev is not null and ts>prev and ts-prev<=interval '45 seconds' then
      start_at:=greatest(prev,coalesce(credited,prev));
      n:=greatest(0,floor(extract(epoch from ts-start_at))::integer);
      if n>0 then
        boundary:=day_start((ts at time zone app_tz())::date);
        first_n:=greatest(0,least(n,floor(extract(epoch from boundary-start_at))::integer));
        if first_n>0 then
          insert into site_activity_days values(u,((ts at time zone app_tz())::date-1),first_n)
            on conflict(user_id,day) do update set seconds=site_activity_days.seconds+excluded.seconds;
        end if;
        if n>first_n then
          insert into site_activity_days values(u,(ts at time zone app_tz())::date,n-first_n)
            on conflict(user_id,day) do update set seconds=site_activity_days.seconds+excluded.seconds;
        end if;
      end if;
    end if;
    insert into site_activity_sessions values(u,p_session,ts) on conflict(user_id,session_id) do update set last_ping=excluded.last_ping;
    insert into site_activity_clock values(u,ts) on conflict(user_id) do update set credited_at=excluded.credited_at;
    delete from site_activity_sessions where user_id=u and last_ping<ts-interval '5 minutes';
  end if;
  select coalesce(seconds,0) into total from site_activity_days where user_id=u and day=(ts at time zone app_tz())::date;
  return coalesce(total,0);
end $$;

create or replace function public.v46_leaderboard(p_kind text,p_limit integer default 100)
returns table(rank bigint,user_id uuid,username text,display_name text,avatar_url text,equipped_frame text,
  level integer,score bigint,lessons_viewed bigint)
language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'غير مصرح'; end if;
  if p_kind='active' then
    return query with scores as (
      select p.id,p.username,p.display_name,p.avatar_url,p.equipped_frame,p.level,p.created_at,
        coalesce(d.seconds,0)::bigint as seconds
      from profiles p left join site_activity_days d on d.user_id=p.id and d.day=app_today()
      where not p.banned and p.role<>'admin'
    )
    select row_number() over(order by s.seconds desc,s.created_at,s.id),s.id,s.username,s.display_name,
      s.avatar_url,s.equipped_frame,s.level,s.seconds,0::bigint from scores s where s.seconds>0
      order by 1 limit greatest(1,least(coalesce(p_limit,100),200));
  elsif p_kind in ('academy','rich') then
    return query select * from v3_leaderboard(p_kind,p_limit);
  else raise exception 'تصنيف غير صالح'; end if;
end $$;

create or replace function public.earning_status_v46() returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(case when chat_premium_status() and x->>'cap' is not null
    and x->>'unit'<>'exp_week' and x->>'kind' not in ('admin_adjust','admin_grant','donation_in','donation_out','shop')
    then x || jsonb_build_object('base_cap',(x->>'cap')::integer,'cap',(x->>'cap')::integer*2)
    else x end),'[]'::jsonb)
  from jsonb_array_elements(earning_status()) x
$$;
revoke all on function public.track_site_time(uuid,boolean),public.v46_leaderboard(text,integer),public.earning_status_v46() from public,anon;
grant execute on function public.track_site_time(uuid,boolean),public.v46_leaderboard(text,integer),public.earning_status_v46() to authenticated;
notify pgrst,'reload schema';
commit;
