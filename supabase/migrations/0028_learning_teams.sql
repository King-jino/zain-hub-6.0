-- Seasonal learning teams. Scores count accepted submissions made during membership.
begin;
create table if not exists public.learning_teams (
  id uuid primary key default gen_random_uuid(), name text not null check(char_length(name) between 3 and 40),
  owner_id uuid not null references public.profiles(id) on delete cascade, active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists learning_team_name on public.learning_teams(lower(name)) where active;
create table if not exists public.learning_team_members (
  id uuid primary key default gen_random_uuid(), team_id uuid not null references public.learning_teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade, joined_at timestamptz not null default now(), left_at timestamptz
);
create unique index if not exists learning_one_team on public.learning_team_members(user_id) where left_at is null;
create table if not exists public.learning_seasons (
  id uuid primary key default gen_random_uuid(), title text not null check(char_length(title) between 3 and 100),
  starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
  reward integer not null default 100 check(reward between 0 and 10000),
  results jsonb, finalized_at timestamptz
);
alter table public.learning_teams enable row level security;
alter table public.learning_team_members enable row level security;
alter table public.learning_seasons enable row level security;
revoke all on public.learning_teams,public.learning_team_members,public.learning_seasons from anon,authenticated;

create or replace function public.team_create(p_name text) returns uuid
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); t uuid;
begin
  perform 1 from profiles where id=u and not banned and role<>'admin' for update;
  if not found then raise exception 'إنشاء الفرق متاح للأعضاء'; end if;
  if exists(select 1 from learning_team_members where user_id=u and left_at is null) then raise exception 'أنت ضمن فريق بالفعل'; end if;
  insert into learning_teams(name,owner_id) values(trim(p_name),u) returning id into t;
  insert into learning_team_members(team_id,user_id) values(t,u);
  return t;
end $$;
create or replace function public.team_join(p_team uuid) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid();
begin
  perform 1 from profiles where id=u and not banned and role<>'admin' for update;
  if not found then raise exception 'الانضمام متاح للأعضاء'; end if;
  if exists(select 1 from learning_team_members where user_id=u and left_at is null) then raise exception 'أنت ضمن فريق بالفعل'; end if;
  perform 1 from learning_teams where id=p_team and active for update;
  if not found then raise exception 'الفريق غير متاح'; end if;
  if (select count(*) from learning_team_members where team_id=p_team and left_at is null)>=20 then raise exception 'الفريق مكتمل'; end if;
  insert into learning_team_members(team_id,user_id) values(p_team,u);
end $$;
create or replace function public.team_leave() returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); t uuid; successor uuid;
begin
  select team_id into t from learning_team_members where user_id=u and left_at is null;
  if t is null then return; end if;
  perform 1 from learning_teams where id=t for update;
  update learning_team_members set left_at=now() where user_id=u and team_id=t and left_at is null;
  select user_id into successor from learning_team_members where team_id=t and left_at is null order by joined_at,id limit 1;
  if successor is null then update learning_teams set active=false where id=t;
  else update learning_teams set owner_id=successor where id=t and owner_id=u; end if;
end $$;
create or replace function public.season_scores(p_season uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce((select results from learning_seasons where id=p_season and finalized_at is not null),
    (select coalesce(jsonb_agg(to_jsonb(r) order by r.score desc,r.name),'[]'::jsonb) from (
      select t.id,t.name,count(h.id)::int*10 as score
      from learning_teams t join learning_team_members m on m.team_id=t.id
      join learning_seasons s on s.id=p_season
      left join homework h on h.user_id=m.user_id and h.status='accepted'
        and h.created_at>=greatest(s.starts_at,m.joined_at)
        and h.created_at<least(s.ends_at,coalesce(m.left_at,now()))
      group by t.id,t.name having count(h.id)>0
    ) r))
$$;
create or replace function public.teams_overview() returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'غير مصرح'; end if;
  return jsonb_build_object(
    'mine',(select team_id from learning_team_members where user_id=auth.uid() and left_at is null),
    'teams',coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from (
      select a.id,a.name,count(m.id)::int as members from learning_teams a
      left join learning_team_members m on m.team_id=a.id and m.left_at is null
      where a.active group by a.id,a.name) t),'[]'::jsonb),
    'seasons',coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('scores',season_scores(s.id)) order by s.starts_at desc)
      from learning_seasons s where s.ends_at>=now()-interval '90 days'),'[]'::jsonb)
  );
end $$;
create or replace function public.season_create(p_title text,p_start timestamptz,p_end timestamptz,p_reward int) returns uuid
language plpgsql security definer set search_path=public as $$
declare s uuid;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  insert into learning_seasons(title,starts_at,ends_at,reward) values(trim(p_title),p_start,p_end,p_reward) returning id into s;
  return s;
end $$;
create or replace function public.season_finalize(p_season uuid) returns void
language plpgsql security definer set search_path=public as $$
declare s learning_seasons%rowtype; v_scores jsonb; top_score int; r record;
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  select * into s from learning_seasons where id=p_season for update;
  if not found or s.ends_at>now() then raise exception 'المنافسة لم تنته بعد'; end if;
  if s.finalized_at is not null then return; end if;
  v_scores:=season_scores(p_season);
  select max((x->>'score')::int) into top_score from jsonb_array_elements(v_scores) x;
  if s.reward>0 and top_score>0 then
    for r in select distinct m.user_id from learning_team_members m
      join homework h on h.user_id=m.user_id and h.status='accepted'
      where h.created_at>=greatest(s.starts_at,m.joined_at) and h.created_at<least(s.ends_at,coalesce(m.left_at,now()))
      and m.team_id in (select (x->>'id')::uuid from jsonb_array_elements(v_scores) x where (x->>'score')::int=top_score)
    loop
      perform ledger(r.user_id,s.reward,'team_season','جائزة المنافسة الجماعية','season',p_season::text,
        'season:'||p_season||':'||r.user_id,auth.uid(),true,false);
    end loop;
  end if;
  update learning_seasons set results=v_scores,finalized_at=now() where id=p_season;
end $$;
revoke all on function public.team_create(text),public.team_join(uuid),public.team_leave(),
  public.season_scores(uuid),public.teams_overview(),public.season_create(text,timestamptz,timestamptz,int),
  public.season_finalize(uuid) from public,anon;
grant execute on function public.team_create(text),public.team_join(uuid),public.team_leave(),
  public.season_scores(uuid),public.teams_overview(),public.season_create(text,timestamptz,timestamptz,int),
  public.season_finalize(uuid) to authenticated;
commit;
