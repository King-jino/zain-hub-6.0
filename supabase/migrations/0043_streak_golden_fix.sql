begin;
-- Qualify the column and rename the local array to avoid SQLSTATE 42702.
create or replace function public.claim_daily_login() returns jsonb
language plpgsql security definer set search_path=public as $$
declare
 u uuid:=auth.uid(); p profiles%rowtype; s login_streak_extra%rowtype;
 d date:=public.app_today(); n integer; reward integer; got integer; bonus integer:=0;
 m integer; v_milestones integer[]:=array[3,7,15,30,60,90,180,365];
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u for update;
 if not found or p.banned then raise exception 'الحساب غير متاح'; end if;
 insert into login_streak_extra(user_id) values(u) on conflict do nothing;
 select * into s from login_streak_extra where user_id=u for update;
 if p.last_login_date=d then return jsonb_build_object('claimed',false,'streak',p.login_streak); end if;
 if p.last_login_date=d-1 then n:=p.login_streak+1;
 else
  if p.last_login_date is not null and p.login_streak>0 then
   update login_streak_extra set broken_days=greatest(broken_days,p.login_streak) where user_id=u;
  end if;
  n:=1;
 end if;
 update profiles set last_login_date=d,login_streak=n where id=u;
 select coalesce((value->>'daily_login')::integer,0) into reward from settings where key='xp';
 got:=public.ledger(u,coalesce(reward,0),'daily_login','تسجيل الدخول اليومي','login',d::text,'login:'||u||':'||d);
 foreach m in array v_milestones loop
  if n>=m and not m=any(s.milestones) then
   bonus:=bonus+m*5;
   update login_streak_extra x set milestones=array_append(x.milestones,m) where x.user_id=u;
   perform public.ledger(u,m*5,'login_milestone','إنجاز سلسلة الدخول','login_milestone',m::text,'login-milestone:'||u||':'||m);
  end if;
 end loop;
 perform public.check_achievements(u);
 return jsonb_build_object('claimed',true,'streak',n,'xp',got,'bonus',bonus);
end $$;

create table if not exists public.golden_spins(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,
 spin_date date not null,points integer not null,exp integer not null,slot integer not null,
 unique(user_id,spin_date)
);
alter table public.golden_spins enable row level security;
create or replace function public.golden_spin_status() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; last_day date; d date:=app_today();
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u;
 select max(spin_date) into last_day from golden_spins where user_id=u;
 return jsonb_build_object(
  'available',coalesce(not p.banned and p.last_login_date=d and p.login_streak>=7 and (last_day is null or d>=last_day+7),false),
  'days',coalesce(p.login_streak,0),'next_date',case when last_day is null then null else last_day+7 end,
  'days_until',greatest(0,7-coalesce(p.login_streak,0),coalesce(last_day+7-d,0))
 );
end $$;
create or replace function public.spin_golden_roulette() returns jsonb
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; d date:=app_today(); i integer;
 pts integer[]:=array[500,1000,2500,5000,8000,12000,16000,20000];
 ex integer[]:=array[1000,1500,2000,3000,4500,6000,8000,10000]; sid uuid;
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u for update;
 if not found or p.banned or p.last_login_date is distinct from d or p.login_streak<7
 or exists(select 1 from golden_spins where user_id=u and spin_date>d-7) then
  raise exception 'تفتح الروليت بعد سبعة أيام دخول متتالية وكل سبعة أيام بعدها';
 end if;
 i:=1+floor(random()*cardinality(pts))::integer;
 insert into golden_spins(user_id,spin_date,points,exp,slot) values(u,d,pts[i],ex[i],i-1) returning id into sid;
 perform ledger(u,pts[i],'golden_spin','الروليت الذهبية','golden_spin',sid::text,'gold:'||sid,null,false,false);
 perform add_exp(u,ex[i],'golden_spin','gold-exp:'||sid);
 return jsonb_build_object('slot',i-1,'points',pts[i],'exp',ex[i]);
end $$;
grant execute on function public.claim_daily_login(),public.golden_spin_status(),public.spin_golden_roulette() to authenticated;
notify pgrst,'reload schema';
commit;
