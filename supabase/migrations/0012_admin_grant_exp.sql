-- Administrative EXP awards use the existing level and reward system.
create or replace function public.admin_grant_exp(
  p_user uuid, p_amount integer, p_reason text, p_request uuid
) returns integer
language plpgsql security definer set search_path = public as $$
declare awarded integer;
begin
  perform public._require_admin();
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then
    raise exception 'كمية الخبرة يجب أن تكون بين 1 و1000000';
  end if;
  if coalesce(trim(p_reason), '') = '' or length(p_reason) > 500 or p_request is null then
    raise exception 'السبب مطلوب بحد أقصى 500 حرف';
  end if;
  if not exists(select 1 from public.profiles where id = p_user and not banned) then
    raise exception 'العضو غير موجود أو محظور';
  end if;
  awarded := public.add_exp(p_user, p_amount, 'admin_grant', 'admin_grant:' || p_request::text);
  if awarded > 0 then
    insert into public.audit_log(actor, action, target, details)
    values (auth.uid(), 'grant_exp', p_user::text, jsonb_build_object('amount', awarded, 'reason', trim(p_reason), 'request', p_request));
    perform public.notify(p_user, 'exp', 'حصلت على خبرة', '+' || awarded || ' EXP · ' || trim(p_reason), '/profile');
  end if;
  return awarded;
end $$;
revoke all on function public.admin_grant_exp(uuid,integer,text,uuid) from public, anon;
grant execute on function public.admin_grant_exp(uuid,integer,text,uuid) to authenticated;
