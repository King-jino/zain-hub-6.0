-- خصم الخبرة من عضو بواسطة الإدارة
create or replace function public.admin_remove_exp(
  p_user uuid, p_amount integer, p_reason text, p_request uuid
) returns integer
language plpgsql security definer set search_path = public as $$
declare current_exp integer; removed integer;
begin
  perform public._require_admin();
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then
    raise exception 'كمية الخبرة يجب أن تكون بين 1 و1000000';
  end if;
  if coalesce(trim(p_reason), '') = '' or length(p_reason) > 500 or p_request is null then
    raise exception 'السبب مطلوب بحد أقصى 500 حرف';
  end if;
  select exp into current_exp from public.profiles where id = p_user for update;
  if not found then raise exception 'العضو غير موجود'; end if;
  -- نفس الطلب لا يُخصم مرتين
  if exists(select 1 from public.audit_log where action = 'remove_exp' and details->>'request' = p_request::text) then
    return 0;
  end if;
  removed := least(p_amount, current_exp);
  if removed = 0 then return 0; end if;
  update public.profiles set exp = exp - removed where id = p_user;
  perform public.sync_level(p_user);
  insert into public.audit_log(actor, action, target, details)
  values (auth.uid(), 'remove_exp', p_user::text, jsonb_build_object('amount', removed, 'reason', trim(p_reason), 'request', p_request));
  perform public.notify(p_user, 'exp', 'خُصمت منك خبرة', '-' || removed || ' EXP · ' || trim(p_reason), '/profile');
  return removed;
end $$;
revoke all on function public.admin_remove_exp(uuid,integer,text,uuid) from public, anon;
grant execute on function public.admin_remove_exp(uuid,integer,text,uuid) to authenticated;
