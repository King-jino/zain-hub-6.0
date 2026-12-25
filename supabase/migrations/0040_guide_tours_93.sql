begin;

-- سجل واحد لكل عضو. لا تعيد دعوة لاحقة جولة سبق عرضها.
create table if not exists public.guide_tours (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 requested_at timestamptz not null default now(),
 started_at timestamptz,
 completed_at timestamptz
);
alter table public.guide_tours enable row level security;

create or replace function public.admin_launch_guide_tour(p_users uuid[] default null)
returns integer language plpgsql security definer set search_path=public as $$
declare n integer;
begin
 perform public._require_admin();
 if p_users is not null and cardinality(p_users)=0 then
  raise exception 'اختر عضواً واحداً على الأقل';
 end if;
 insert into public.guide_tours(user_id)
 select id from public.profiles
 where not banned and (p_users is null or id=any(p_users))
 on conflict(user_id) do nothing;
 get diagnostics n = row_count;
 return n;
end $$;

-- يحجز العرض لجهاز واحد عند بدء الجولة، بما في ذلك الجولة التلقائية للجدد.
create or replace function public.claim_guide_tour()
returns boolean language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); n integer;
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and not banned) then return false; end if;
 insert into public.guide_tours(user_id)
 select id from public.profiles
 where id=uid and created_at>=now()-interval '24 hours' and level<=2
 on conflict(user_id) do nothing;
 update public.guide_tours set started_at=now()
 where user_id=uid and started_at is null;
 get diagnostics n = row_count;
 return n=1;
end $$;

-- يدعم أيضاً نقل علامة الإكمال المحلية من الإصدار السابق.
create or replace function public.complete_guide_tour()
returns void language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then return; end if;
 insert into public.guide_tours(user_id,started_at,completed_at) values(uid,now(),now())
 on conflict(user_id) do update set
  started_at=coalesce(guide_tours.started_at,excluded.started_at),
  completed_at=coalesce(guide_tours.completed_at,excluded.completed_at);
end $$;

create or replace function public.admin_guide_tour_stats()
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 perform public._require_admin();
 return (select jsonb_build_object('pending',count(*) filter(where started_at is null),
  'started',count(*) filter(where started_at is not null),
  'completed',count(*) filter(where completed_at is not null)) from public.guide_tours);
end $$;

grant execute on function public.admin_launch_guide_tour(uuid[]),public.claim_guide_tour(),
 public.complete_guide_tour(),public.admin_guide_tour_stats() to authenticated;
notify pgrst,'reload schema';
commit;
