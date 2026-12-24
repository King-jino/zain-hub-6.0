-- Transfers move spendable points without creating lifetime points or EXP.
create or replace function public.donate_points(p_user uuid, p_amount integer, p_request uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare sender uuid := auth.uid(); sender_name text; recipient_name text; key text; n integer;
begin
  if sender is null or sender = p_user or p_user is null or p_request is null then
    raise exception 'مستلم غير صالح';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then
    raise exception 'كمية النقاط غير صالحة';
  end if;
  -- Consistent lock order also handles simultaneous transfers in both directions.
  perform 1 from public.profiles where id in (sender, p_user) order by id for update;
  select count(*) into n from public.profiles where id in (sender, p_user) and not banned;
  if n <> 2 then raise exception 'الحساب غير متاح'; end if;
  key := 'donation:' || sender || ':' || p_request;
  if exists(select 1 from public.xp_transactions where idempotency_key = key || ':out') then return false; end if;
  select username into sender_name from public.profiles where id = sender;
  select username into recipient_name from public.profiles where id = p_user;
  perform public.ledger(sender, -p_amount, 'donation_out', 'تبرع إلى ' || recipient_name, 'donation', p_user::text,
                        key || ':out', sender, false, false);
  perform public.ledger(p_user, p_amount, 'donation_in', 'تبرع من ' || sender_name, 'donation', sender::text,
                        key || ':in', sender, false, false);
  return true;
end $$;
revoke all on function public.donate_points(uuid,integer,uuid) from public, anon;
grant execute on function public.donate_points(uuid,integer,uuid) to authenticated;

create or replace function public.get_leaderboard(p_period text default 'all', p_limit integer default 100)
returns table (rank bigint, user_id uuid, username text, display_name text, avatar_url text, xp bigint,
               level integer, level_name text, tasks_done bigint, equipped_title text, equipped_frame text)
language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_period = 'weekly' then v_from := date_trunc('week', now() at time zone public.app_tz()) at time zone public.app_tz();
  elsif p_period = 'monthly' then v_from := date_trunc('month', now() at time zone public.app_tz()) at time zone public.app_tz();
  elsif p_period not in ('all','level') or p_period is null then raise exception 'فترة غير صالحة'; end if;
  return query
  with scores as (
    select p.id, p.username, p.display_name, p.avatar_url, p.level, p.equipped_title, p.equipped_frame, p.created_at,
      case when p_period = 'level' then p.exp::bigint
           when v_from is null then p.xp_lifetime::bigint
           else coalesce((select sum(t.amount) from public.xp_transactions t where t.user_id = p.id
             and t.amount > 0 and t.kind not in ('donation_in','donation_out') and t.created_at >= v_from),0)::bigint end as score,
      (select count(*) from public.task_submissions s where s.user_id = p.id and s.status = 'completed'
        and (v_from is null or s.completed_at >= v_from)) as done
    from public.profiles p where not p.banned and p.role <> 'admin'
  )
  select row_number() over (order by case when p_period = 'level' then sc.level end desc nulls last, sc.score desc, sc.created_at, sc.id), sc.id, sc.username, sc.display_name,
    sc.avatar_url, sc.score, sc.level, public.level_name(sc.level), sc.done, sc.equipped_title, sc.equipped_frame
  from scores sc where sc.score > 0 or p_period = 'level'
  order by 1 limit greatest(1, least(coalesce(p_limit, 100), 200));
end $$;

create or replace function public.check_achievements(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles%rowtype; a record; v_rank int; v_done int; v_ok boolean;
begin
  select * into p from public.profiles where id = p_user;
  select count(*) into v_done from public.task_submissions where user_id = p_user and status = 'completed';
  select count(*) + 1 into v_rank from public.profiles x
   where not x.banned and x.role <> 'admin' and (x.xp_lifetime > p.xp_lifetime or (x.xp_lifetime = p.xp_lifetime and x.created_at < p.created_at));
  if p.role = 'admin' then v_rank := 2147483647; end if;
  for a in select * from public.achievements where active loop
    v_ok := case a.metric
      when 'login_streak' then p.login_streak >= a.threshold
      when 'level' then p.level >= a.threshold
      when 'top3' then p.xp_lifetime > 0 and v_rank <= a.threshold
      when 'lifetime_xp' then p.xp_lifetime >= a.threshold
      when 'tasks_completed' then v_done >= a.threshold
      else false end;
    if v_ok then perform public.grant_achievement(p_user, a.code); end if;
  end loop;
  if p.xp_lifetime > 0 and v_rank <= 3 and not exists (
       select 1 from public.notifications where user_id = p_user and kind = 'top3'
         and created_at > now() - interval '7 days') then
    perform public.notify(p_user, 'top3', 'أنت ضمن أفضل 3!', 'مركزك الحالي: ' || v_rank, '/leaderboard');
  end if;
end $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'dau', (select count(*) from public.profiles where last_login_date = public.app_today()),
    'tasks_completed', (select count(*) from public.task_submissions where status = 'completed'),
    'pending_reviews', (select count(*) from public.task_submissions where status = 'pending'),
    'xp_distributed', (select coalesce(sum(amount),0) from public.xp_transactions where amount > 0 and kind <> 'donation_in'),
    'xp_spent', (select coalesce(-sum(amount),0) from public.xp_transactions where kind in ('purchase','wheel_cost')),
    'top_posts', coalesce((select jsonb_agg(x) from (
        select po.title, count(*) as completions from public.task_submissions s
        join public.tasks t on t.id = s.task_id join public.ig_posts po on po.id = t.post_id
        where s.status = 'completed' group by po.title order by 2 desc limit 5) x), '[]'::jsonb),
    'top_users', coalesce((select jsonb_agg(x) from (
        select p.username, count(*) as actions from public.xp_transactions t join public.profiles p on p.id = t.user_id
        where p.role <> 'admin' and not p.banned and t.kind <> 'donation_in' and t.amount > 0 and t.created_at > now() - interval '7 days' group by p.username order by 2 desc limit 5) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- Transfers never award EXP, even if activity settings change.
create or replace function public.ledger(
  p_user uuid, p_amount integer, p_kind text,
  p_reason text default null, p_ref_type text default null, p_ref_id text default null,
  p_idem text default null, p_actor uuid default null,
  p_lifetime boolean default true, p_enforce_cap boolean default true
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_prof public.profiles%rowtype;
  v_cap integer;
  v_today_sum integer;
  v_new_balance integer;
  v_tx bigint;
begin
  if p_amount = 0 then return 0; end if;

  select * into v_prof from public.profiles where id = p_user for update;   -- قفل الصف: يمنع التزامن
  if not found then raise exception 'المستخدم غير موجود'; end if;
  if v_prof.banned and p_amount > 0 then raise exception 'هذا الحساب محظور'; end if;

  -- الحد اليومي لكل نشاط
  if p_amount > 0 and p_enforce_cap then
    select (value ->> p_kind)::int into v_cap from public.settings where key = 'daily_caps';
    if v_cap is not null then
      select coalesce(sum(amount),0) into v_today_sum from public.xp_transactions
       where user_id = p_user and kind = p_kind and amount > 0
         and created_at >= public.day_start(public.app_today());
      if v_today_sum + p_amount > v_cap then
        raise exception 'وصلت إلى الحد اليومي للنقاط من هذا النشاط';
      end if;
    end if;
  end if;

  v_new_balance := v_prof.xp_balance + p_amount;
  if v_new_balance < 0 then raise exception 'رصيد النقاط غير كافٍ'; end if;

  -- منع التكرار عبر مفتاح فريد
  insert into public.xp_transactions(user_id, amount, kind, reason, ref_type, ref_id, idempotency_key, created_by, balance_after)
  values (p_user, p_amount, p_kind, p_reason, p_ref_type, p_ref_id, p_idem, p_actor, v_new_balance)
  on conflict (idempotency_key) do nothing
  returning id into v_tx;
  if v_tx is null then return 0; end if;   -- نفس العملية نُفذت سابقاً

  update public.profiles set
    xp_balance = v_new_balance,
    xp_lifetime = case when p_lifetime then greatest(0, xp_lifetime + p_amount) else xp_lifetime end
  where id = p_user;

  if p_amount > 0 then
    perform public.notify(p_user, 'xp', '+' || p_amount || ' نقطة', coalesce(p_reason, p_kind), '/profile');
  end if;

  -- EXP: قيمته مستقلة عن عدد النقاط، ولا تمنحه إلا الأنشطة المذكورة في إعداد exp
  if p_amount > 0 and p_kind not in ('donation_in','donation_out') then
    perform public.add_exp(p_user, (select (value->>p_kind)::int from public.settings where key = 'exp'), p_kind, 'pts:' || v_tx);
  end if;

  if p_amount > 0 and p_lifetime then perform public.check_achievements(p_user); end if;
  return p_amount;
end $$;
