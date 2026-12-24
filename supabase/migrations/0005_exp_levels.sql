-- ============================================================
-- 0005: نظام EXP و100 مستوى (مستقل عن نقاط الشراء)
-- يُنفَّذ بعد 0001..0004، ويمكن إعادة تنفيذه بأمان
-- ============================================================
do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='profiles' and column_name='exp') then
    alter table public.profiles add column exp integer not null default 0 check (exp >= 0);
    update public.profiles set exp = xp_lifetime;   -- لا يخسر الأعضاء الحاليون تعبهم
  end if;
end $$;

insert into public.settings(key, value) values
 ('level_curve', '{"base":50,"step":10}'),
 ('exp', '{"daily_login":20,"daily_challenge":30,"special_challenge":40,"task_comment":20,"task_like":10,"task_repost":20,"task_share":25,"contest_win":100,"chat":1}'),
 ('exp_caps', '{"chat":20}'),
 ('exp_rules', '{"shop_weekly_cap":500,"chat_cooldown_seconds":60,"chat_min_length":5}')
on conflict (key) do nothing;

create table if not exists public.exp_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null check (amount > 0),
  kind text not null,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists exp_tx_user_idx on public.exp_transactions (user_id, kind, created_at desc);

create table if not exists public.level_rewards (
  level integer primary key check (level between 1 and 100),
  title text,
  points integer not null default 0 check (points >= 0),
  frame text check (frame in ('neon','violet','gold','flame'))
);
insert into public.level_rewards(level, title) values (1, 'مبتدئ') on conflict do nothing;

create table if not exists public.level_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  level integer not null,
  title text,
  frame text,
  points integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, level)
);

-- مجموع EXP اللازم لبلوغ المستوى
create or replace function public.exp_for_level(p_level integer) returns integer
language sql stable set search_path = public as $$
  select ((p_level - 1) * (value->>'base')::int + (value->>'step')::int * (p_level - 1) * (p_level - 2) / 2)::int
  from public.settings where key = 'level_curve'
$$;
create or replace function public.level_for(p_xp integer) returns integer
language sql stable set search_path = public as $$
  select coalesce(max(n), 1)::int from generate_series(1, 100) n where public.exp_for_level(n) <= p_xp
$$;
create or replace function public.level_name(p_level integer) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select title from public.level_rewards where level <= p_level and coalesce(title,'') <> ''
                    order by level desc limit 1), 'عضو')
$$;

create or replace function public.grant_level_rewards(p_user uuid, p_level integer) returns void
language plpgsql security definer set search_path = public as $$
declare r public.level_rewards%rowtype; n int;
begin
  for r in select * from public.level_rewards where level between 2 and p_level order by level loop
    insert into public.level_claims(user_id, level, title, frame, points)
    values (p_user, r.level, r.title, r.frame, r.points) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 and r.points > 0 then
      perform public.ledger(p_user, r.points, 'level_reward', 'جائزة المستوى ' || r.level, 'level', r.level::text,
                            'level:' || r.level || ':' || p_user, null, false, false);
    end if;
  end loop;
end $$;

create or replace function public.sync_level(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_old int; v_new int; v_exp int; v_banned boolean;
begin
  select level, exp, banned into v_old, v_exp, v_banned from public.profiles where id = p_user for update;
  v_new := public.level_for(v_exp);
  if v_new <> v_old then update public.profiles set level = v_new where id = p_user; end if;
  if v_banned then return; end if;
  if v_new > v_old then
    perform public.notify(p_user, 'level', 'مستوى جديد: ' || v_new, 'لقبك الآن: ' || public.level_name(v_new), '/profile');
  end if;
  perform public.grant_level_rewards(p_user, v_new);
  perform public.check_achievements(p_user);
end $$;

-- الدالة الوحيدة التي تمنح EXP. الحد اليومي يقصّ الزيادة بصمت ولا يُفشل العملية
create or replace function public.add_exp(p_user uuid, p_amount integer, p_kind text, p_idem text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_amount int := p_amount; v_cap int; v_sum int; v_tx bigint;
begin
  if coalesce(v_amount, 0) <= 0 then return 0; end if;
  perform 1 from public.profiles where id = p_user and not banned for update;
  if not found then return 0; end if;
  select (value->>p_kind)::int into v_cap from public.settings where key = 'exp_caps';
  if v_cap is not null then
    select coalesce(sum(amount),0) into v_sum from public.exp_transactions
     where user_id = p_user and kind = p_kind and created_at >= public.day_start(public.app_today());
    v_amount := least(v_amount, v_cap - v_sum);
    if v_amount <= 0 then return 0; end if;
  end if;
  insert into public.exp_transactions(user_id, amount, kind, idempotency_key)
  values (p_user, v_amount, p_kind, p_idem) on conflict (idempotency_key) do nothing returning id into v_tx;
  if v_tx is null then return 0; end if;
  update public.profiles set exp = exp + v_amount where id = p_user;
  perform public.sync_level(p_user);
  return v_amount;
end $$;

-- دفتر النقاط: أصبح المستوى يُحسب من EXP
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
  if p_amount > 0 then
    perform public.add_exp(p_user, (select (value->>p_kind)::int from public.settings where key = 'exp'), p_kind, 'pts:' || v_tx);
  end if;

  if p_amount > 0 and p_lifetime then perform public.check_achievements(p_user); end if;
  return p_amount;
end $$;

create or replace function public.equip_item(p_kind text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ok boolean;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_kind not in ('title','frame') then raise exception 'نوع غير صالح'; end if;
  if p_value is null then
    if p_kind = 'title' then update public.profiles set equipped_title = null where id = uid;
    else update public.profiles set equipped_frame = null where id = uid; end if;
    return;
  end if;
  ok := exists (select 1 from public.purchases where user_id = uid and kind = p_kind and grant_value = p_value and status <> 'cancelled');
  if p_kind = 'title' and not ok then
    ok := exists (select 1 from public.user_achievements ua join public.achievements a on a.code = ua.code
                  where ua.user_id = uid and a.title = p_value);
  end if;
  if not ok then
    ok := exists (select 1 from public.level_claims where user_id = uid
                   and case when p_kind = 'title' then title else frame end = p_value);
  end if;
  if not ok then raise exception 'لا تملك هذا العنصر'; end if;
  if p_kind = 'title' then update public.profiles set equipped_title = p_value where id = uid;
  else update public.profiles set equipped_frame = p_value where id = uid; end if;
end $$;

-- EXP من الدردشة (مع مهلة وحد يومي ضد الإغراق)
create or replace function public.chat_exp() returns trigger
language plpgsql security definer set search_path = public as $$
declare rules jsonb;
begin
  select value into rules from public.settings where key = 'exp_rules';
  if char_length(new.body) >= coalesce((rules->>'chat_min_length')::int, 5)
     and not exists (select 1 from public.exp_transactions where user_id = new.user_id and kind = 'chat'
          and created_at > now() - make_interval(secs => coalesce((rules->>'chat_cooldown_seconds')::int, 60))) then
    perform public.add_exp(new.user_id, (select (value->>'chat')::int from public.settings where key='exp'), 'chat', 'chat:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists chat_exp_t on public.chat_messages;
create trigger chat_exp_t after insert on public.chat_messages for each row execute function public.chat_exp();

-- شراء EXP من المتجر (بالنقاط، بسقف أسبوعي)
alter table public.products drop constraint if exists products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('title','frame','item','exp'));
alter table public.products drop constraint if exists products_exp_value;
alter table public.products add constraint products_exp_value
  check (kind <> 'exp' or coalesce(grant_value,'') ~ '^[1-9][0-9]{0,5}$');

create or replace function public.purchase_exp() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cap int; v_sum int;
begin
  select (value->>'shop_weekly_cap')::int into v_cap from public.settings where key = 'exp_rules';
  select coalesce(sum(amount),0) into v_sum from public.exp_transactions
   where user_id = new.user_id and kind = 'shop' and created_at > now() - interval '7 days';
  if v_cap is not null and v_sum + new.grant_value::int > v_cap then
    raise exception 'بلغت الحد الأسبوعي لشراء EXP (% كل 7 أيام)', v_cap;
  end if;
  perform public.add_exp(new.user_id, new.grant_value::int, 'shop', 'shop:' || new.id);
  update public.purchases set status = 'fulfilled' where id = new.id;
  return new;
end $$;
drop trigger if exists purchase_exp_t on public.purchases;
create trigger purchase_exp_t after insert on public.purchases for each row when (new.kind = 'exp') execute function public.purchase_exp();

-- إعادة حساب المستويات بعد تعديل المنحنى أو الجوائز
create or replace function public.admin_recalc_levels() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  perform public._require_admin();
  for r in select id from public.profiles loop perform public.sync_level(r.id); n := n + 1; end loop;
  return n;
end $$;

update public.achievements set threshold = 50, description = 'الوصول إلى المستوى 50' where code = 'legend' and threshold = 5;
update public.profiles set level = public.level_for(exp);
delete from public.settings where key = 'levels';

-- الصلاحيات
alter table public.exp_transactions enable row level security;
alter table public.level_rewards enable row level security;
alter table public.level_claims enable row level security;
drop policy if exists exp_read on public.exp_transactions;
create policy exp_read on public.exp_transactions for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists rewards_read on public.level_rewards;
create policy rewards_read on public.level_rewards for select to authenticated using (true);
drop policy if exists rewards_admin on public.level_rewards;
create policy rewards_admin on public.level_rewards for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists claims_read on public.level_claims;
create policy claims_read on public.level_claims for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.exp_transactions, public.level_rewards, public.level_claims from anon, authenticated;
grant select on public.exp_transactions, public.level_rewards, public.level_claims to authenticated;
grant insert, update, delete on public.level_rewards to authenticated;
revoke execute on function public.add_exp(uuid,integer,text,text), public.sync_level(uuid), public.grant_level_rewards(uuid,integer),
  public.exp_for_level(integer), public.chat_exp(), public.purchase_exp(), public.admin_recalc_levels() from public, anon, authenticated;
grant execute on function public.exp_for_level(integer), public.admin_recalc_levels() to authenticated;
notify pgrst, 'reload schema';
