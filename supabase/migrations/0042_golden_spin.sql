begin;
create table if not exists public.golden_spins(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(id) on delete cascade,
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
 return jsonb_build_object('available',not p.banned and p.last_login_date=d and p.login_streak>=7 and (last_day is null or d>=last_day+7),
 'days',coalesce(p.login_streak,0),'next_date',case when last_day is null then null else last_day+7 end);
end $$;
create or replace function public.spin_golden_roulette() returns jsonb
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; d date:=app_today(); i integer;
 pts integer[]:=array[500,1000,2500,5000,8000,12000,16000,20000];
 ex integer[]:=array[1000,1500,2000,3000,4500,6000,8000,10000];
 sid uuid;
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u for update;
 if not found or p.banned or p.last_login_date is distinct from d or p.login_streak<7
 or exists(select 1 from golden_spins where user_id=u and spin_date>d-7) then
  raise exception 'تفتح الروليت بعد سبعة أيام دخول متتالية وكل سبعة أيام بعدها';
 end if;
 i:=1+floor(random()*8)::integer;
 insert into golden_spins(user_id,spin_date,points,exp,slot) values(u,d,pts[i],ex[i],i-1) returning id into sid;
 perform ledger(u,pts[i],'golden_spin','الروليت الذهبية','golden_spin',sid::text,'gold:'||sid,null,false,false);
 perform add_exp(u,ex[i],'golden_spin','gold-exp:'||sid);
 return jsonb_build_object('slot',i-1,'points',pts[i],'exp',ex[i]);
end $$;
grant execute on function public.golden_spin_status(),public.spin_golden_roulette() to authenticated;
notify pgrst,'reload schema';
commit;
