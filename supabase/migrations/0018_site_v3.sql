-- ZAIN7 HUB 3.0. Apply after 0017_academy_refresh.
begin;
alter table public.lessons add column if not exists duration_minutes integer not null default 15 check(duration_minutes between 1 and 1440);

-- One delivery per confirmed, non-banned member and publication event.
create table if not exists public.academy_mail_events (
  id uuid primary key default gen_random_uuid(), lesson_id uuid not null references public.lessons(id) on delete cascade,
  kind text not null check(kind in ('lesson','homework')), title text not null, duration_minutes integer not null,
  created_at timestamptz not null default now(), unique(lesson_id,kind)
);
create table if not exists public.academy_mail_deliveries (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.academy_mail_events(id) on delete cascade,
  batch_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  state text not null default 'pending' check(state in ('pending','sending','sent','failed')),
  attempts integer not null default 0, next_attempt timestamptz not null default now(),
  lease_until timestamptz, sent_at timestamptz, unique(event_id,user_id)
);
alter table public.academy_mail_events enable row level security;
alter table public.academy_mail_deliveries enable row level security;
revoke all on public.academy_mail_events,public.academy_mail_deliveries from anon,authenticated;

create or replace function public.queue_academy_mail() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; event_id_new uuid;
begin
  if not new.published then return new; end if;
  if tg_op='INSERT' then k := 'lesson';
  elsif not old.published then k := 'lesson';
  elsif old.task is distinct from new.task and coalesce(trim(new.task),'')<>'' then k := 'homework';
  else return new;
  end if;
  insert into public.academy_mail_events(lesson_id,kind,title,duration_minutes)
    values(new.id,k,new.title,new.duration_minutes) on conflict(lesson_id,kind) do nothing returning id into event_id_new;
  if event_id_new is null then return new; end if;
  with members as (
    select p.id,(row_number() over(order by p.id)-1)/100 as grp from public.profiles p join auth.users u on u.id=p.id
    where not p.banned and u.email is not null and u.email_confirmed_at is not null
  ), batches as (select grp,gen_random_uuid() as id from members group by grp)
  insert into public.academy_mail_deliveries(event_id,user_id,batch_id)
    select event_id_new,m.id,b.id from members m join batches b using(grp);
  insert into public.notifications(user_id,kind,title,body,link)
    select p.id,'task',case when k='homework' then 'واجب أكاديمي جديد' else 'درس جديد' end,
      new.title||' · '||new.duration_minutes||' دقيقة','/academy' from public.profiles p where not p.banned;
  return new;
end $$;
drop trigger if exists academy_mail_publish on public.lessons;
create trigger academy_mail_publish after insert or update of published,task on public.lessons
  for each row execute function public.queue_academy_mail();
revoke all on function public.queue_academy_mail() from public,anon,authenticated;

create or replace function public.claim_academy_mail()
returns table(batch_id uuid,delivery_id uuid,email text,kind text,title text,duration_minutes integer)
language plpgsql security definer set search_path = public as $$
declare batch uuid;
begin
  if not pg_try_advisory_xact_lock(31800301) then return; end if;
  select d.batch_id into batch from public.academy_mail_deliveries d
    where (d.state='pending' and d.next_attempt<=now()) or (d.state='sending' and d.lease_until<now())
    order by d.next_attempt,d.id limit 1;
  if batch is null then return; end if;
  update public.academy_mail_deliveries d set state='sending',attempts=d.attempts+1,lease_until=now()+interval '5 minutes'
    where d.batch_id=batch and d.state in ('pending','sending');
  update public.academy_mail_deliveries d set state='failed',lease_until=null
    where d.batch_id=batch and d.state='sending' and not exists (
      select 1 from public.profiles p join auth.users u on u.id=p.id where p.id=d.user_id
      and not p.banned and u.email is not null and u.email_confirmed_at is not null);
  return query select d.batch_id,d.id,u.email::text,e.kind,e.title,e.duration_minutes
    from public.academy_mail_deliveries d join public.academy_mail_events e on e.id=d.event_id
    join auth.users u on u.id=d.user_id where d.batch_id=batch and d.state='sending' order by d.id;
end
$$;
create or replace function public.finish_academy_mail(p_batch uuid,p_ok boolean) returns void
language sql security definer set search_path = public as $$
  update public.academy_mail_deliveries set
    state=case when p_ok then 'sent' when attempts>=8 then 'failed' else 'pending' end,
    sent_at=case when p_ok then now() else sent_at end, lease_until=null,
    next_attempt=now()+interval '15 minutes' where batch_id=p_batch and state='sending'
$$;
revoke all on function public.claim_academy_mail(),public.finish_academy_mail(uuid,boolean) from public,anon,authenticated;
grant execute on function public.claim_academy_mail(),public.finish_academy_mail(uuid,boolean) to service_role;
create or replace function public.admin_academy_mail_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return (select jsonb_build_object('pending',count(*) filter(where state='pending'),
    'sending',count(*) filter(where state='sending'),'sent',count(*) filter(where state='sent'),
    'failed',count(*) filter(where state='failed')) from public.academy_mail_deliveries);
end $$;
create or replace function public.admin_retry_academy_mail() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public._require_admin();
  update public.academy_mail_deliveries set state='pending',attempts=0,next_attempt=now(),lease_until=null where state='failed';
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function public.admin_academy_mail_status(),public.admin_retry_academy_mail() from public,anon;
grant execute on function public.admin_academy_mail_status(),public.admin_retry_academy_mail() to authenticated;

-- Visible chat time. A single server clock per user prevents parallel tabs doubling time.
create table if not exists public.chat_activity_days (
  user_id uuid not null references public.profiles(id) on delete cascade, day date not null,
  seconds integer not null default 0 check(seconds>=0), primary key(user_id,day)
);
create table if not exists public.chat_activity_clock (
  user_id uuid primary key references public.profiles(id) on delete cascade, last_ping timestamptz not null
);
alter table public.chat_activity_days enable row level security;
alter table public.chat_activity_clock enable row level security;
revoke all on public.chat_activity_days,public.chat_activity_clock from anon,authenticated;
create or replace function public.track_chat_time(p_active boolean default true) returns integer
language plpgsql security definer set search_path = public as $$
declare u uuid:=auth.uid(); prev timestamptz; ts timestamptz:=clock_timestamp(); n integer:=0; total integer;
begin
  if u is null or not exists(select 1 from public.profiles where id=u and not banned) then raise exception 'غير مصرح'; end if;
  perform 1 from public.profiles where id=u for update;
  if not p_active then
    delete from public.chat_activity_clock where user_id=u;
    select coalesce(sum(seconds),0)::int into total from public.chat_activity_days where user_id=u;
    return total;
  end if;
  select last_ping into prev from public.chat_activity_clock where user_id=u;
  if prev is not null and ts>prev then n:=least(40,floor(extract(epoch from ts-prev))::int); end if;
  insert into public.chat_activity_clock values(u,ts) on conflict(user_id) do update set last_ping=excluded.last_ping;
  if n>0 then
    insert into public.chat_activity_days(user_id,day,seconds) values(u,public.app_today(),n)
      on conflict(user_id,day) do update set seconds=chat_activity_days.seconds+excluded.seconds;
  end if;
  select coalesce(sum(seconds),0)::int into total from public.chat_activity_days where user_id=u;
  if n>0 and exists(select 1 from public.achievements where active and metric='chat_minutes'
    and threshold*60>total-n and threshold*60<=total) then perform public.check_achievements(u); end if;
  return total;
end $$;
revoke all on function public.track_chat_time(boolean) from public,anon;
grant execute on function public.track_chat_time(boolean) to authenticated;

-- Two-day periods begin at local midnight on alternating days.
create table if not exists public.academy_lesson_views (
  user_id uuid references public.profiles(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  viewed_at timestamptz not null default now(), primary key(user_id,lesson_id)
);
alter table public.academy_lesson_views enable row level security;
revoke all on public.academy_lesson_views from anon,authenticated;
create or replace function public.mark_lesson_view(p_lesson uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.lesson_open(p_lesson) then raise exception 'الدرس غير متاح'; end if;
  insert into public.academy_lesson_views(user_id,lesson_id) values(auth.uid(),p_lesson) on conflict do nothing;
end $$;
revoke all on function public.mark_lesson_view(uuid) from public,anon;
grant execute on function public.mark_lesson_view(uuid) to authenticated;
create or replace function public.v3_leaderboard(p_kind text,p_limit integer default 100)
returns table(rank bigint,user_id uuid,username text,display_name text,avatar_url text,equipped_frame text,
  level integer,score bigint,lessons_viewed bigint)
language plpgsql stable security definer set search_path = public as $$
declare start_day date:=date '2026-01-01'+(floor((public.app_today()-date '2026-01-01')/2.0)*2)::int;
begin
  if auth.uid() is null then raise exception 'غير مصرح'; end if;
  if p_kind not in ('active','academy','rich') or p_kind is null then raise exception 'تصنيف غير صالح'; end if;
  return query with scores as (
    select p.id,p.username,p.display_name,p.avatar_url,p.equipped_frame,p.level,p.created_at,
      (select count(*) from public.academy_lesson_views v where v.user_id=p.id) as views,
      case p_kind
      when 'active' then coalesce((select sum(d.seconds) from public.chat_activity_days d
        where d.user_id=p.id and d.day>=start_day and d.day<start_day+2),0)::bigint
      when 'academy' then (select count(*) from public.homework h where h.user_id=p.id and h.status='accepted')
      else p.xp_balance::bigint end as value
    from public.profiles p where not p.banned and p.role<>'admin'
  )
  select row_number() over(order by s.value desc,case when p_kind='academy' then s.views else 0 end desc,s.created_at,s.id),
    s.id,s.username,s.display_name,s.avatar_url,s.equipped_frame,s.level,s.value,s.views
    from scores s where s.value>0 or (p_kind='academy' and s.views>0)
    order by 1 limit greatest(1,least(coalesce(p_limit,100),200));
end $$;
revoke all on function public.v3_leaderboard(text,integer) from public,anon;
grant execute on function public.v3_leaderboard(text,integer) to authenticated;

alter table public.achievements drop constraint if exists achievements_metric_check;
alter table public.achievements add constraint achievements_metric_check check(metric in
 ('login_streak','level','top3','lifetime_xp','tasks_completed','dubbing_win','manual','chat_minutes','donated','spent','homework_count'));
insert into public.achievements(code,name,description,icon,metric,threshold,title) values
 ('chat_50','بداية الحوار','50 دقيقة في الدردشة','💬','chat_minutes',50,'المحاور'),
 ('chat_100','نجم الحوار','100 دقيقة في الدردشة','⚡','chat_minutes',100,'نجم الحوار'),
 ('chat_300','سفير الحوار','300 دقيقة في الدردشة','🌟','chat_minutes',300,'سفير الحوار'),
 ('donor_100','المساند','التبرع بـ 100 نقطة','🎁','donated',100,'المساند'),
 ('donor_1000','كريم المجتمع','التبرع بـ 1000 نقطة','💝','donated',1000,'كريم المجتمع'),
 ('spender_1000','مبذر الأموال','إنفاق 1000 نقطة في المتجر أو التبرعات','💸','spent',1000,'مبذر الأموال'),
 ('spender_5000','خبير الإنفاق','إنفاق 5000 نقطة في المتجر أو التبرعات','🛍️','spent',5000,'خبير الإنفاق'),
 ('study_1','أول خطوة','قبول أول واجب أكاديمي','📖','homework_count',1,'متعلم'),
 ('study_5','طالب مجتهد','قبول 5 واجبات أكاديمية','📚','homework_count',5,'طالب مجتهد'),
 ('study_20','باحث المعرفة','قبول 20 واجباً أكاديمياً','🎓','homework_count',20,'باحث المعرفة'),
 ('streak_3','بداية السلسلة','الدخول 3 أيام متتالية','🔥','login_streak',3,'بداية السلسلة'),
 ('streak_14','ثابت الحضور','الدخول 14 يوماً متتالياً','🔥','login_streak',14,'ثابت الحضور'),
 ('streak_30','ملك الحضور','الدخول 30 يوماً متتالياً','👑','login_streak',30,'ملك الحضور')
on conflict(code) do nothing;

create or replace function public.check_achievements(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles%rowtype; a record; r integer; done integer; mins bigint; donated bigint; spent bigint; hw integer; ok boolean;
begin
  select * into p from public.profiles where id=p_user;
  if not found or p.banned then return; end if;
  select count(*) into done from public.task_submissions where user_id=p_user and status='completed';
  select count(*) into hw from public.homework where user_id=p_user and status='accepted';
  select coalesce(sum(seconds),0)/60 into mins from public.chat_activity_days where user_id=p_user;
  select coalesce(sum(-amount) filter(where kind='donation_out'),0),
    coalesce(sum(-amount) filter(where kind in ('donation_out','purchase','cosmetic_purchase')),0)
    into donated,spent from public.xp_transactions where user_id=p_user and amount<0;
  select count(*)+1 into r from public.profiles x where not x.banned and x.role<>'admin'
    and (x.xp_lifetime>p.xp_lifetime or (x.xp_lifetime=p.xp_lifetime and x.created_at<p.created_at));
  for a in select * from public.achievements where active loop
    ok:=case a.metric when 'login_streak' then p.login_streak>=a.threshold
      when 'level' then p.level>=a.threshold when 'top3' then p.role<>'admin' and p.xp_lifetime>0 and r<=a.threshold
      when 'lifetime_xp' then p.xp_lifetime>=a.threshold when 'tasks_completed' then done>=a.threshold
      when 'chat_minutes' then mins>=a.threshold when 'donated' then donated>=a.threshold
      when 'spent' then spent>=a.threshold when 'homework_count' then hw>=a.threshold else false end;
    if ok then perform public.grant_achievement(p_user,a.code); end if;
  end loop;
end $$;
create or replace function public.v3_spend_achievements() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.amount<0 and new.kind in ('donation_out','purchase','cosmetic_purchase') then
    perform public.check_achievements(new.user_id);
  end if;
  return new;
end $$;
drop trigger if exists v3_spend_achievements on public.xp_transactions;
create constraint trigger v3_spend_achievements after insert on public.xp_transactions
  deferrable initially deferred for each row execute function public.v3_spend_achievements();
create or replace function public.v3_homework_achievements() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status='accepted' then perform public.check_achievements(new.user_id); end if;
  return new;
end $$;
drop trigger if exists v3_homework_achievements on public.homework;
create trigger v3_homework_achievements after insert or update of status on public.homework
  for each row execute function public.v3_homework_achievements();
revoke all on function public.v3_spend_achievements(),public.v3_homework_achievements() from public,anon,authenticated;

create table if not exists public.achievement_point_rewards (
  code text primary key references public.achievements(code) on delete cascade, points integer not null check(points>=0)
);
insert into public.achievement_point_rewards values
 ('chat_50',25),('chat_100',60),('chat_300',150),('donor_100',15),('donor_1000',75),
 ('spender_1000',20),('spender_5000',100),('study_1',10),('study_5',30),('study_20',100)
on conflict(code) do nothing;
alter table public.achievement_point_rewards enable row level security;
revoke all on public.achievement_point_rewards from anon,authenticated;
create or replace function public.v3_achievement_points() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  select points into n from public.achievement_point_rewards where code=new.code;
  if n>0 and exists(select 1 from public.profiles where id=new.user_id and not banned) then
    perform public.ledger(new.user_id,n,'achievement_reward','جائزة إنجاز',null,null,
      'achievement:'||new.user_id||':'||new.code,null,true,false);
  end if;
  return new;
end $$;
drop trigger if exists v3_achievement_points on public.user_achievements;
create trigger v3_achievement_points after insert on public.user_achievements
  for each row execute function public.v3_achievement_points();
revoke all on function public.v3_achievement_points() from public,anon,authenticated;

create table if not exists public.login_streak_rewards (
  days integer primary key check(days>0), points integer not null check(points>=0), exp integer not null check(exp>=0)
);
insert into public.login_streak_rewards values(3,15,10),(7,40,25),(14,80,50),(30,200,100) on conflict do nothing;
create table if not exists public.login_streak_claims (
  user_id uuid references public.profiles(id) on delete cascade, days integer references public.login_streak_rewards(days),
  claimed_at timestamptz not null default now(), primary key(user_id,days)
);
alter table public.login_streak_rewards enable row level security;
alter table public.login_streak_claims enable row level security;
drop policy if exists streak_rewards_read on public.login_streak_rewards;
create policy streak_rewards_read on public.login_streak_rewards for select to authenticated using(true);
drop policy if exists streak_claims_read on public.login_streak_claims;
create policy streak_claims_read on public.login_streak_claims for select to authenticated using(user_id=auth.uid() or public.is_admin());
revoke all on public.login_streak_rewards,public.login_streak_claims from anon,authenticated;
grant select on public.login_streak_rewards,public.login_streak_claims to authenticated;
create or replace function public.v3_streak_award() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; k text;
begin
  if new.banned then return new; end if;
  for r in select * from public.login_streak_rewards where days<=new.login_streak order by days loop
    insert into public.login_streak_claims(user_id,days) values(new.id,r.days) on conflict do nothing;
    if found then
      k:='streak:'||new.id||':'||r.days;
      if r.points>0 then perform public.ledger(new.id,r.points,'streak_reward','جائزة سلسلة الدخول',null,null,k,null,true,false); end if;
      perform public.add_exp(new.id,r.exp,'streak_reward',k||':exp');
      perform public.notify(new.id,'achievement','جائزة سلسلة الدخول','بلغت '||r.days||' أيام متتالية','/rewards');
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists v3_streak_award on public.profiles;
create trigger v3_streak_award after update of login_streak on public.profiles
  for each row when (old.login_streak is distinct from new.login_streak) execute function public.v3_streak_award();
revoke all on function public.v3_streak_award() from public,anon,authenticated;

create table if not exists public.member_ideas (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check(kind in ('bug','suggestion')), title text not null check(char_length(title) between 3 and 120),
  body text not null check(char_length(body) between 10 and 4000),
  status text not null default 'pending' check(status in ('pending','accepted','rejected')),
  response text, reward_points integer not null default 0, reward_exp integer not null default 0,
  reviewed_by uuid references public.profiles(id), created_at timestamptz not null default now(), reviewed_at timestamptz
);
alter table public.member_ideas enable row level security;
drop policy if exists member_ideas_read on public.member_ideas;
create policy member_ideas_read on public.member_ideas for select to authenticated using(user_id=auth.uid() or public.is_admin());
revoke all on public.member_ideas from anon,authenticated;
grant select on public.member_ideas to authenticated;
create or replace function public.submit_member_idea(p_kind text,p_title text,p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare u uuid:=auth.uid(); v uuid; 
begin
  if u is null or not exists(select 1 from public.profiles where id=u and not banned) then raise exception 'غير مصرح'; end if;
  perform 1 from public.profiles where id=u for update;
  if p_kind is null or p_kind not in ('bug','suggestion') or
    char_length(trim(coalesce(p_title,''))) not between 3 and 120 or
    char_length(trim(coalesce(p_body,''))) not between 10 and 4000 then raise exception 'بيانات غير صالحة'; end if;
  if (select count(*) from public.member_ideas where user_id=u and created_at>=public.day_start(public.app_today()))>=5
    then raise exception 'الحد اليومي خمسة إرساليات'; end if;
  insert into public.member_ideas(user_id,kind,title,body) values(u,p_kind,trim(p_title),trim(p_body)) returning id into v;
  insert into public.notifications(user_id,kind,title,body,link)
    select id,'task','اقتراح أو بلاغ جديد',trim(p_title),'/admin/ideas' from public.profiles where role='admin' and not banned;
  return v;
end $$;
create or replace function public.review_member_idea(p_id uuid,p_accept boolean,p_points integer,p_exp integer,p_response text)
returns void language plpgsql security definer set search_path = public as $$
declare i public.member_ideas%rowtype; k text;
begin
  perform public._require_admin();
  if p_accept is null or p_points is null or p_exp is null or p_points not between 0 and 10000 or p_exp not between 0 and 10000
    or char_length(coalesce(p_response,''))>1000 then raise exception 'قيمة المكافأة أو الرد غير صالح'; end if;
  select * into i from public.member_ideas where id=p_id for update;
  if not found or i.status<>'pending' then raise exception 'الإرسال غير متاح للمراجعة'; end if;
  k:='idea:'||i.id;
  update public.member_ideas set status=case when p_accept then 'accepted' else 'rejected' end,
    response=left(p_response,1000),reward_points=case when p_accept then p_points else 0 end,
    reward_exp=case when p_accept then p_exp else 0 end,reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
  if p_accept and exists(select 1 from public.profiles where id=i.user_id and not banned) then
    if p_points>0 then perform public.ledger(i.user_id,p_points,'idea_reward','مكافأة اقتراح أو بلاغ',null,null,k,auth.uid(),true,false); end if;
    if p_exp>0 then perform public.add_exp(i.user_id,p_exp,'idea_reward',k||':exp'); end if;
  end if;
  perform public.notify(i.user_id,'achievement',case when p_accept then 'قُبل إرسالكم' else 'تمت مراجعة إرسالكم' end,
    coalesce(p_response,i.title),'/ideas');
end $$;
revoke all on function public.submit_member_idea(text,text,text),public.review_member_idea(uuid,boolean,integer,integer,text) from public,anon;
grant execute on function public.submit_member_idea(text,text,text),public.review_member_idea(uuid,boolean,integer,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
