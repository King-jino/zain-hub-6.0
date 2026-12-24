-- 0008: كلمة Level بدل مستوى (بعد 0005)
create or replace function public.grant_level_rewards(p_user uuid, p_level integer) returns void
language plpgsql security definer set search_path = public as $$
declare r public.level_rewards%rowtype; n int;
begin
  for r in select * from public.level_rewards where level between 2 and p_level order by level loop
    insert into public.level_claims(user_id, level, title, frame, points)
    values (p_user, r.level, r.title, r.frame, r.points) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 and r.points > 0 then
      perform public.ledger(p_user, r.points, 'level_reward', 'جائزة Level ' || r.level, 'level', r.level::text,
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
    perform public.notify(p_user, 'level', 'Level جديد: ' || v_new, 'لقبك الآن: ' || public.level_name(v_new), '/profile');
  end if;
  perform public.grant_level_rewards(p_user, v_new);
  perform public.check_achievements(p_user);
end $$;
update public.achievements set description = 'الوصول إلى Level 50' where code = 'legend';
