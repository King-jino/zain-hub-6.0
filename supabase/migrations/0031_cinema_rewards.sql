-- Cinema rewards. Apply after 0030.
begin;
create table public.cinema_reward_config (
  singleton boolean primary key default true check(singleton),
  host_points_min integer not null default 1 check(host_points_min between 0 and 1000),
  host_exp_min integer not null default 1 check(host_exp_min between 0 and 1000),
  audience_points_min integer not null default 1 check(audience_points_min between 0 and 1000),
  audience_exp_min integer not null default 0 check(audience_exp_min between 0 and 1000),
  viewer_points_min integer not null default 1 check(viewer_points_min between 0 and 1000),
  viewer_exp_min integer not null default 1 check(viewer_exp_min between 0 and 1000),
  max_points integer not null default 300 check(max_points between 0 and 100000),
  max_exp integer not null default 300 check(max_exp between 0 and 100000)
);
insert into cinema_reward_config(singleton) values(true);
create table public.cinema_runs (
  id uuid primary key, host_id uuid not null references profiles(id),
  host_seconds integer not null default 0, ended_at timestamptz
);
create table public.cinema_watch (
  run_id uuid references cinema_runs(id), user_id uuid references profiles(id),
  seconds integer not null default 0, last_tick timestamptz not null default now(),
  primary key(run_id,user_id)
);
create table public.cinema_results (
  run_id uuid references cinema_runs(id), user_id uuid references profiles(id),
  seconds integer not null, audience_minutes integer not null, viewers integer not null,
  points integer not null, exp integer not null, acknowledged boolean not null default false,
  primary key(run_id,user_id)
);
alter table cinema_reward_config enable row level security;
alter table cinema_runs enable row level security;
alter table cinema_watch enable row level security;
alter table cinema_results enable row level security;
revoke all on cinema_reward_config,cinema_runs,cinema_watch,cinema_results from anon,authenticated;
create function public.cinema_reward_settings() returns jsonb language sql stable security definer set search_path=public as $$
  select to_jsonb(c)-'singleton' from cinema_reward_config c where singleton and is_admin()
$$;
create function public.set_cinema_reward_settings(p_config jsonb) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform _require_admin();
  update cinema_reward_config set host_points_min=(p_config->>'host_points_min')::int,
    host_exp_min=(p_config->>'host_exp_min')::int,audience_points_min=(p_config->>'audience_points_min')::int,
    audience_exp_min=(p_config->>'audience_exp_min')::int,viewer_points_min=(p_config->>'viewer_points_min')::int,
    viewer_exp_min=(p_config->>'viewer_exp_min')::int,max_points=(p_config->>'max_points')::int,max_exp=(p_config->>'max_exp')::int
    where singleton;
end $$;
create function public.cinema_settle(p_run uuid) returns void
language plpgsql security definer set search_path=public as $$
declare r cinema_runs%rowtype; c cinema_reward_config%rowtype; w record; audience integer; total integer;
  pts integer; xp integer; paid integer; gained integer;
begin
  select * into r from cinema_runs where id=p_run for update;
  if not found or r.ended_at is not null then return; end if;
  select * into c from cinema_reward_config where singleton;
  select count(*)::int,coalesce(sum(seconds/60),0)::int into audience,total
    from cinema_watch where run_id=p_run and user_id<>r.host_id and seconds>0;
  for w in select user_id,seconds from cinema_watch where run_id=p_run and user_id<>r.host_id
    union all select r.host_id,r.host_seconds loop
    if not exists(select 1 from profiles where id=w.user_id and not banned) then continue; end if;
    if w.user_id=r.host_id then
      pts:=least(c.max_points,(r.host_seconds/60)*c.host_points_min+total*c.audience_points_min);
      xp:=least(c.max_exp,(r.host_seconds/60)*c.host_exp_min+total*c.audience_exp_min);
    else
      pts:=least(c.max_points,(w.seconds/60)*c.viewer_points_min);
      xp:=least(c.max_exp,(w.seconds/60)*c.viewer_exp_min);
    end if;
    paid:=0; gained:=0;
    if pts>0 then paid:=ledger(w.user_id,pts,'cinema_reward','مكافأة السينيما','cinema',p_run::text,
      'cinema-points:'||p_run||':'||w.user_id,null,true,false); end if;
    if xp>0 then gained:=add_exp(w.user_id,xp,'cinema_reward','cinema-exp:'||p_run||':'||w.user_id); end if;
    insert into cinema_results values(p_run,w.user_id,w.seconds,total,audience,paid,gained,false) on conflict do nothing;
  end loop;
  update cinema_runs set ended_at=now() where id=p_run;
end $$;
create or replace function public.cinema_start(p_source text,p_video text default null) returns uuid
language plpgsql security definer set search_path=public as $$
declare sid uuid:=gen_random_uuid(); old_id uuid; old_beat timestamptz;
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) or p_source is null or p_source not in ('youtube','device')
    or (p_source='youtube' and (p_video is null or p_video !~ '^[A-Za-z0-9_-]{11}$'))
    then raise exception 'مصدر غير صالح'; end if;
  perform pg_advisory_xact_lock(650065);
  select session_id,heartbeat into old_id,old_beat from cinema_session;
  if old_id is not null and old_beat>now()-interval '90 seconds' then raise exception 'يوجد بث نشط بالفعل'; end if;
  if old_id is not null then perform cinema_settle(old_id); end if;
  insert into cinema_session values(true,auth.uid(),p_source,p_video,true,0,now(),now(),sid)
  on conflict(singleton) do update set host_id=excluded.host_id,source=excluded.source,video_id=excluded.video_id,
    playing=true,position_seconds=0,changed_at=now(),heartbeat=now(),session_id=sid;
  insert into cinema_runs(id,host_id) values(sid,auth.uid());
  insert into cinema_watch(run_id,user_id) values(sid,auth.uid());
  return sid;
end $$;
create function public.cinema_tick(p_session uuid default null,p_visible boolean default true) returns void
language plpgsql security definer set search_path=public as $$
declare s cinema_session%rowtype; prev timestamptz; delta integer:=0;
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) then raise exception 'غير مصرح'; end if;
  perform pg_advisory_xact_lock(650065);
  select * into s from cinema_session;
  if not found then return; end if;
  if s.heartbeat<=now()-interval '90 seconds' then
    perform cinema_settle(s.session_id); delete from cinema_session where session_id=s.session_id; return;
  end if;
  if p_session is distinct from s.session_id then return; end if;
  select last_tick into prev from cinema_watch where run_id=p_session and user_id=auth.uid() for update;
  if prev is not null and p_visible and s.playing then
    delta:=greatest(0,least(20,floor(extract(epoch from now()-prev))::integer));
  end if;
  insert into cinema_watch(run_id,user_id,seconds,last_tick) values(p_session,auth.uid(),delta,now())
  on conflict(run_id,user_id) do update set seconds=cinema_watch.seconds+excluded.seconds,last_tick=now();
  if s.host_id=auth.uid() then
    update cinema_session set heartbeat=now() where session_id=p_session;
    update cinema_runs set host_seconds=host_seconds+delta where id=p_session;
  end if;
end $$;
create or replace function public.cinema_update(p_session uuid,p_playing boolean,p_position integer) returns void
language plpgsql security definer set search_path=public as $$
begin
  update cinema_session set playing=p_playing,position_seconds=greatest(0,least(coalesce(p_position,0),86400)),
    changed_at=now(),heartbeat=now() where host_id=auth.uid() and session_id=p_session;
  if not found then raise exception 'البث غير متاح'; end if;
  update cinema_watch set last_tick=now() where run_id=p_session;
end $$;
create or replace function public.cinema_stop(p_session uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform pg_advisory_xact_lock(650065);
  if not exists(select 1 from cinema_session where host_id=auth.uid() and session_id=p_session)
    then raise exception 'البث غير متاح'; end if;
  perform cinema_settle(p_session);
  delete from cinema_session where session_id=p_session;
end $$;
create function public.cinema_pending_results() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.run_id),'[]'::jsonb) from cinema_results r
  where user_id=auth.uid() and not acknowledged
$$;
create function public.cinema_ack(p_run uuid) returns void language sql security definer set search_path=public as $$
  update cinema_results set acknowledged=true where run_id=p_run and user_id=auth.uid()
$$;
revoke all on function public.cinema_settle(uuid),public.cinema_reward_settings(),public.set_cinema_reward_settings(jsonb),
  public.cinema_tick(uuid,boolean),public.cinema_pending_results(),public.cinema_ack(uuid) from public,anon,authenticated;
grant execute on function public.cinema_reward_settings(),public.set_cinema_reward_settings(jsonb),
  public.cinema_tick(uuid,boolean),public.cinema_pending_results(),public.cinema_ack(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
