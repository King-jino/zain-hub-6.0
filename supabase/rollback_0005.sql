-- التراجع عن نظام EXP. نفّذه فقط إن كنت نفّذت 0005_exp_levels.sql
begin;
drop trigger if exists chat_exp_t on public.chat_messages;
drop trigger if exists purchase_exp_t on public.purchases;
insert into public.settings(key, value) values ('levels', '[{"level":1,"name":"مبتدئ","min":0},{"level":2,"name":"هاوٍ","min":100},{"level":3,"name":"محترف","min":300},{"level":4,"name":"أسطورة","min":700},{"level":5,"name":"النخبة","min":1500}]') on conflict (key) do nothing;

create or replace function public.level_for(p_xp integer) returns integer
language sql stable set search_path = public as $$
  select coalesce(max((l->>'level')::int), 1)
  from public.settings s, jsonb_array_elements(s.value) l
  where s.key = 'levels' and (l->>'min')::int <= p_xp
$$;

create or replace function public.level_name(p_level integer) returns text
language sql stable set search_path = public as $$
  select l->>'name' from public.settings s, jsonb_array_elements(s.value) l
  where s.key='levels' and (l->>'level')::int = p_level
$$;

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
  v_new_level integer;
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
  where id = p_user
  returning level_for(xp_lifetime) into v_new_level;

  if p_amount > 0 then
    perform public.notify(p_user, 'xp', '+' || p_amount || ' نقطة', coalesce(p_reason, p_kind), '/profile');
  end if;

  if v_new_level <> v_prof.level then
    update public.profiles set level = v_new_level where id = p_user;
    if v_new_level > v_prof.level then
      perform public.notify(p_user, 'level', 'مستوى جديد: ' || public.level_name(v_new_level),
                            'وصلت إلى المستوى ' || v_new_level, '/profile');
    end if;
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
  if not ok then raise exception 'لا تملك هذا العنصر'; end if;
  if p_kind = 'title' then update public.profiles set equipped_title = p_value where id = uid;
  else update public.profiles set equipped_frame = p_value where id = uid; end if;
end $$;

update public.products set active = false where kind = 'exp';
update public.achievements set threshold = 5, description = 'الوصول إلى المستوى الخامس' where code = 'legend';
update public.profiles set level = public.level_for(xp_lifetime);
notify pgrst, 'reload schema';
commit;
