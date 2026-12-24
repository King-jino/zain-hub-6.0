-- ZAIN7 HUB 4.5. Apply after 0020.
begin;
create or replace function public.premium_price(p_price integer,p_user uuid default auth.uid()) returns integer
language sql stable security definer set search_path=public as $$
  select case when chat_premium_status(p_user) then ceil(p_price*0.85)::integer else p_price end
$$;
create table if not exists public.chat_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade, allow_direct boolean not null default true
);
alter table public.chat_preferences enable row level security;
revoke all on public.chat_preferences from anon,authenticated;
create or replace function public.set_direct_preference(p_allowed boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) or p_allowed is null then raise exception 'غير مصرح'; end if;
  insert into chat_preferences values(auth.uid(),p_allowed) on conflict(user_id) do update set allow_direct=excluded.allow_direct;
end $$;
create or replace function public.my_direct_preference() returns boolean
language sql stable security definer set search_path=public as $$
  select coalesce((select allow_direct from chat_preferences where user_id=auth.uid()),true)
$$;
create or replace function public.can_direct_chat(p_user uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and not banned)
    and exists(select 1 from profiles where id=p_user and not banned)
    and (is_admin() or coalesce((select allow_direct from chat_preferences where user_id=p_user),true))
    and not chat_pair_blocked(auth.uid(),p_user)
$$;
-- Existing private conversations also obey the recipient's preference for new messages.
create or replace function public.open_direct_chat(p_user uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); a uuid; b uuid; r uuid;
begin
  if u is null or u=p_user or not can_direct_chat(p_user) then raise exception 'المحادثة غير متاحة'; end if;
  a:=least(u,p_user); b:=greatest(u,p_user);
  perform pg_advisory_xact_lock(hashtextextended(a::text||b::text,0));
  select room_id into r from chat_direct_pairs where first_id=a and second_id=b;
  if found then return r; end if;
  insert into chat_rooms(name,description,icon,visibility,is_direct,slow_mode_seconds)
    values('محادثة خاصة','محادثة بين عضوين','✉️','private',true,0) returning id into r;
  insert into chat_direct_pairs values(a,b,r);
  insert into room_members(room_id,user_id) values(r,a),(r,b);
  return r;
end $$;
alter function public.send_message(uuid,text,text,bigint) rename to send_message_v4;
revoke all on function public.send_message_v4(uuid,text,text,bigint) from public,anon,authenticated;
create or replace function public.send_message(p_room uuid,p_body text,p_image text default null,p_reply bigint default null) returns bigint
language plpgsql security definer set search_path=public as $$
declare peer uuid;
begin
  select case when first_id=auth.uid() then second_id else first_id end into peer
    from chat_direct_pairs where room_id=p_room and auth.uid() in(first_id,second_id);
  if peer is not null and not can_direct_chat(peer) then raise exception 'المحادثة غير متاحة'; end if;
  return send_message_v4(p_room,p_body,p_image,p_reply);
end $$;
create or replace function public.heart_message(p_id bigint) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from chat_messages m where m.id=p_id and not m.deleted and room_access(m.room_id))
    or exists(select 1 from chat_mutes where user_id=auth.uid() and until>now()) then raise exception 'غير مصرح'; end if;
  insert into chat_reactions(message_id,user_id,emoji) values(p_id,auth.uid(),'❤️')
    on conflict(message_id,user_id) do update set emoji='❤️';
end $$;
create or replace function public.forward_chat_message(p_id bigint,p_room uuid) returns bigint
language plpgsql security definer set search_path=public as $$
declare m chat_messages%rowtype;
begin
  select * into m from chat_messages where id=p_id and not deleted;
  if not found or not room_access(m.room_id) or not room_access(p_room) then raise exception 'غير مصرح'; end if;
  if m.sticker_id is not null then return send_chat_sticker(p_room,m.sticker_id,null); end if;
  return send_message(p_room,left('↪ إعادة توجيه' || chr(10) || replace(m.body,'@','＠'),500),m.image_url,null);
end $$;
create table if not exists public.chat_hidden_messages (
  user_id uuid references public.profiles(id) on delete cascade, message_id bigint references public.chat_messages(id) on delete cascade,
  primary key(user_id,message_id)
);
alter table public.chat_hidden_messages enable row level security;
revoke all on public.chat_hidden_messages from anon,authenticated;
grant select on public.chat_hidden_messages to authenticated;
create policy hidden_messages_read on public.chat_hidden_messages for select to authenticated using(user_id=auth.uid());
create or replace function public.hide_chat_message(p_id bigint) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from chat_messages m where m.id=p_id and room_access(m.room_id)) then raise exception 'غير مصرح'; end if;
  insert into chat_hidden_messages values(auth.uid(),p_id) on conflict do nothing;
end $$;
-- Mention all joined members at most once per hour per room, for room managers only.
create table if not exists public.chat_everyone_clock (
  room_id uuid primary key references public.chat_rooms(id) on delete cascade, last_at timestamptz not null
);
alter table public.chat_everyone_clock enable row level security;
revoke all on public.chat_everyone_clock from anon,authenticated;
create or replace function public.notify_mentions() returns trigger
language plpgsql security definer set search_path=public as $$
declare n integer;
begin
  if new.body ~* '(^|[[:space:]])@(all|الكل)([[:space:]،,!?؟:]|$)' then
    if not room_manage(new.room_id) or exists(select 1 from chat_rooms where id=new.room_id and is_direct) then
      raise exception 'منشن الجميع متاح لمشرفي الغرفة'; end if;
    insert into chat_everyone_clock values(new.room_id,now()) on conflict(room_id) do update set last_at=excluded.last_at
      where chat_everyone_clock.last_at<now()-interval '1 hour';
    get diagnostics n=row_count;
    if n=0 then raise exception 'انتظر ساعة بين منشنات الجميع'; end if;
    insert into notifications(user_id,kind,title,body,link)
      select m.user_id,'chat_mention','منشن للجميع',left(new.body,60),'/chat?room='||new.room_id
      from room_members m where m.room_id=new.room_id and m.user_id<>new.user_id and room_access(new.room_id,m.user_id);
  end if;
  insert into notifications(user_id,kind,title,body,link)
  select p.id,'chat_mention','ذكرك أحدهم في الشات',left(new.body,60),'/chat?room='||new.room_id
  from profiles p where p.id<>new.user_id and room_access(new.room_id,p.id) and lower(p.username) in
    (select lower(rtrim(m[1],'.')) from regexp_matches(new.body,'@([^[:space:]@،,!?؟:]+)','g') m) limit 5;
  return new;
end $$;

alter table public.chat_notes add column if not exists color text not null default 'blue';
alter table public.chat_notes add column if not exists audio_url text;
alter table public.chat_notes drop constraint if exists chat_notes_body_check;
alter table public.chat_notes add constraint chat_notes_body_check check(char_length(body)<=80 and (char_length(body)>0 or audio_url is not null));
alter table public.chat_notes drop constraint if exists chat_notes_color_check;
alter table public.chat_notes add constraint chat_notes_color_check check(color in ('blue','violet','gold','mint','rose','sunset'));
create or replace function public.publish_chat_note(p_body text,p_color text,p_audio text default null) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); b text:=trim(coalesce(p_body,''));
begin
  if not exists(select 1 from profiles where id=u and not banned) or char_length(b)>80
    or p_color not in ('blue','violet','gold','mint','rose','sunset') then raise exception 'نوت غير صالحة'; end if;
  if p_audio is not null and (p_audio !~ '^https://.*/storage/v1/object/public/chat/' or
    p_audio !~ ('/chat/'||u::text||'/[0-9a-f-]+\.(webm|m4a|ogg)$')) then raise exception 'رابط الصوت غير صالح'; end if;
  if b='' and p_audio is null then delete from chat_notes where user_id=u; return; end if;
  insert into chat_notes(user_id,body,color,audio_url,expires_at) values(u,b,p_color,p_audio,now()+interval '24 hours')
  on conflict(user_id) do update set body=excluded.body,color=excluded.color,audio_url=excluded.audio_url,expires_at=excluded.expires_at;
end $$;

create table if not exists public.chat_bubble_catalog (
  code text primary key, name text not null, price integer not null check(price between 0 and 100000000), active boolean not null default true
);
create table if not exists public.chat_bubble_owned (
  user_id uuid references public.profiles(id) on delete cascade, code text references public.chat_bubble_catalog(code),
  primary key(user_id,code)
);
create table if not exists public.chat_bubble_equipped (
  user_id uuid primary key references public.profiles(id) on delete cascade, code text references public.chat_bubble_catalog(code)
);
alter table public.chat_bubble_catalog enable row level security;
alter table public.chat_bubble_owned enable row level security;
alter table public.chat_bubble_equipped enable row level security;
revoke all on public.chat_bubble_catalog,public.chat_bubble_owned,public.chat_bubble_equipped from anon,authenticated;
grant select on public.chat_bubble_catalog,public.chat_bubble_owned,public.chat_bubble_equipped to authenticated;
create policy bubble_catalog_read on public.chat_bubble_catalog for select to authenticated using(active or is_admin());
create policy bubble_owned_read on public.chat_bubble_owned for select to authenticated using(user_id=auth.uid() or is_admin());
create policy bubble_equipped_read on public.chat_bubble_equipped for select to authenticated using(user_id=auth.uid() or is_admin());
insert into public.chat_bubble_catalog(code,name,price) values
 ('s01','المحيط',100),('s02','النيون',120),('s03','الشفق',140),('s04','الزمرد',160),('s05','الورد',180),
 ('s06','الغروب',200),('s07','الذهب',220),('s08','اللازورد',240),('s09','اللافندر',260),('s10','الجليد',280),
 ('s11','البرق',300),('s12','الياقوت',320),('s13','المرجان',340),('s14','الفضة',360),('s15','المجرة',380),
 ('s16','الفيروز',400),('s17','الكرز',420),('s18','الكسوف',440),('s19','الكريستال',460),('s20','الفجر',500)
 on conflict(code) do nothing;
create or replace function public.buy_chat_bubble(p_code text,p_price integer) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); item chat_bubble_catalog%rowtype;
begin
  perform 1 from profiles where id=u and not banned for update;
  if not found or not chat_premium_status(u) then raise exception 'تحتاج عضوية مميزة'; end if;
  select * into item from chat_bubble_catalog where code=p_code and active for share;
  if not found or p_price is distinct from item.price then raise exception 'السعر تغير أو العنصر غير متاح'; end if;
  if exists(select 1 from chat_bubble_owned where user_id=u and code=p_code) then raise exception 'الفقاعة مملوكة'; end if;
  if item.price>0 then perform ledger(u,-premium_price(item.price,u),'chat_bubble','فتح فقاعة '||item.name,null,null,null,u,false,false); end if;
  insert into chat_bubble_owned values(u,p_code);
end $$;
create or replace function public.equip_chat_bubble(p_code text) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid();
begin
  if not exists(select 1 from profiles where id=u and not banned) then raise exception 'غير مصرح'; end if;
  if p_code is null then delete from chat_bubble_equipped where user_id=u; return; end if;
  if not chat_premium_status(u) or not exists(select 1 from chat_bubble_owned o join chat_bubble_catalog c on c.code=o.code
    where o.user_id=u and o.code=p_code and c.active) then raise exception 'الفقاعة غير متاحة'; end if;
  insert into chat_bubble_equipped values(u,p_code) on conflict(user_id) do update set code=excluded.code;
end $$;
create or replace function public.chat_bubble_styles(p_room uuid,p_users uuid[]) returns table(user_id uuid,code text)
language sql stable security definer set search_path=public as $$
  select e.user_id,e.code from chat_bubble_equipped e join chat_bubble_catalog c on c.code=e.code
  where room_access(p_room) and e.user_id=any(p_users[1:200]) and chat_premium_status(e.user_id) and c.active
$$;
create or replace function public.admin_price_chat_bubble(p_code text,p_price integer,p_active boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform _require_admin();
  if p_price not between 0 and 100000000 or p_price is null or p_active is null then raise exception 'سعر غير صالح'; end if;
  update chat_bubble_catalog set price=p_price,active=p_active where code=p_code;
  if not found then raise exception 'فقاعة غير موجودة'; end if;
  insert into audit_log(actor,action,target,details) values(auth.uid(),'chat_bubble_price',p_code,jsonb_build_object('price',p_price,'active',p_active));
end $$;
create table if not exists public.admin_bulk_awards (
  request_id uuid primary key, actor uuid references public.profiles(id), created_at timestamptz not null default now()
);
alter table public.admin_bulk_awards enable row level security;
revoke all on public.admin_bulk_awards from anon,authenticated;
create or replace function public.admin_bulk_award(p_users uuid[],p_all boolean,p_points integer,p_exp integer,p_reason text,p_request uuid)
returns integer language plpgsql security definer set search_path=public as $$
declare r record; n integer:=0;
begin
  perform _require_admin();
  if p_request is null or coalesce(trim(p_reason),'')='' or length(p_reason)>500 or
    p_points is null or p_exp is null or p_points not between 0 and 1000000 or p_exp not between 0 and 1000000 or p_points+p_exp=0
    or (not coalesce(p_all,false) and coalesce(cardinality(p_users),0) not between 1 and 500) then raise exception 'بيانات المنح غير صالحة'; end if;
  insert into admin_bulk_awards(request_id,actor) values(p_request,auth.uid()) on conflict do nothing;
  if not found then return 0; end if;
  for r in select id from profiles where not banned and (p_all or id=any(p_users)) order by id for update loop
    if p_points>0 then perform ledger(r.id,p_points,'admin_adjust',trim(p_reason),'bulk',p_request::text,'bulk:'||p_request||':'||r.id,auth.uid(),true,false); end if;
    if p_exp>0 then perform add_exp(r.id,p_exp,'admin_grant','bulk_exp:'||p_request||':'||r.id); end if;
    n:=n+1;
  end loop;
  insert into audit_log(actor,action,target,details) values(auth.uid(),'bulk_award',p_request::text,
    jsonb_build_object('count',n,'points',p_points,'exp',p_exp,'reason',trim(p_reason),'all',p_all));
  return n;
end $$;
create or replace function public.add_exp(p_user uuid, p_amount integer, p_kind text, p_idem text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare v_amount int := p_amount; v_cap int; v_sum int; v_tx bigint;
begin
  if coalesce(v_amount, 0) <= 0 then return 0; end if;
  if p_kind not in ('admin_grant','admin_adjust','shop') and public.chat_premium_status(p_user) then v_amount:=v_amount*2; end if;
  perform 1 from public.profiles where id = p_user and not banned for update;
  if not found then return 0; end if;
  select (value->>p_kind)::int into v_cap from public.settings where key = 'exp_caps';
  if v_cap is not null and p_kind not in ('admin_grant','admin_adjust','shop') and public.chat_premium_status(p_user) then v_cap:=v_cap*2; end if;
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
  if p_amount>0 and p_lifetime and p_kind not in ('admin_adjust','donation_in','donation_out') and public.chat_premium_status(p_user) then
    p_amount:=p_amount*2;
  end if;

  select * into v_prof from public.profiles where id = p_user for update;   -- قفل الصف: يمنع التزامن
  if not found then raise exception 'المستخدم غير موجود'; end if;
  if v_prof.banned and p_amount > 0 then raise exception 'هذا الحساب محظور'; end if;

  -- الحد اليومي لكل نشاط
  if p_amount > 0 and p_enforce_cap then
    select (value ->> p_kind)::int into v_cap from public.settings where key = 'daily_caps';
    if v_cap is not null and p_lifetime and p_kind not in ('admin_adjust','donation_in','donation_out') and public.chat_premium_status(p_user) then v_cap:=v_cap*2; end if;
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
revoke all on function public.add_exp(uuid,integer,text,text),public.ledger(uuid,integer,text,text,text,text,text,uuid,boolean,boolean) from public,anon,authenticated;
create or replace function public.buy_product(p_product uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); pr public.products%rowtype; v_bal int; v_cnt int; v_purchase uuid; v_price integer;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select xp_balance into v_bal from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'هذا الحساب محظور أو غير موجود'; end if;
  select * into pr from public.products where id = p_product for update;
  if not found or not pr.active then raise exception 'المنتج غير متاح'; end if;
  if pr.stock is not null and pr.stock <= 0 then raise exception 'نفدت الكمية'; end if;
  select count(*) into v_cnt from public.purchases where user_id = uid and product_id = p_product and status <> 'cancelled';
  if pr.kind in ('title','frame') and v_cnt > 0 then raise exception 'تملك هذا العنصر مسبقاً'; end if;
  if pr.per_user_limit is not null and v_cnt >= pr.per_user_limit then raise exception 'بلغت الحد الأقصى لشراء هذا المنتج'; end if;
  v_price:=public.premium_price(pr.price,uid);
  if v_bal < v_price then raise exception 'رصيد النقاط غير كافٍ'; end if;

  insert into public.purchases(user_id, product_id, product_name, kind, grant_value, price)
  values (uid, pr.id, pr.name, pr.kind, pr.grant_value, v_price) returning id into v_purchase;
  perform public.ledger(uid, -v_price, 'purchase', 'شراء: ' || pr.name, 'purchase', v_purchase::text,
                        'purchase:' || v_purchase, null, false, false);
  if pr.stock is not null then update public.products set stock = stock - 1 where id = pr.id; end if;
  perform public.notify(uid, 'purchase', 'تمت عملية الشراء', pr.name, '/profile');
  return jsonb_build_object('purchase_id', v_purchase, 'price', v_price);
end $$;

create or replace function public.buy_cosmetic(p_code text, p_price integer) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles%rowtype; item public.cosmetic_catalog%rowtype; v_price integer;
begin
  if uid is null then raise exception 'غير مصرح'; end if;
  select * into item from public.cosmetic_catalog where code = p_code and active for share;
  if not found then raise exception 'التخصيص غير متاح'; end if;
  if p_price is distinct from item.price then raise exception 'تغير السعر، أعد فتح المتجر'; end if;
  select * into p from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'غير مصرح'; end if;
  if p.level < item.min_level then raise exception 'المستوى المطلوب %', item.min_level; end if;
  if exists(select 1 from public.cosmetic_ownership where user_id = uid and code = p_code) then
    raise exception 'تملك هذا التخصيص بالفعل';
  end if;
  v_price:=public.premium_price(item.price,uid);
  if v_price > 0 then
    perform public.ledger(uid, -v_price, 'cosmetic_purchase', 'شراء ' || item.name,
      'cosmetic', p_code, null, uid, false, false);
  end if;
  insert into public.cosmetic_ownership(user_id, code, price_paid) values (uid, p_code, v_price);
end $$;
create or replace function public.spin_wheel() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); w jsonb; v_today int; v_cost int := 0; v_total numeric; v_r numeric; v_acc numeric := 0;
  prize jsonb; v_prize jsonb; v_free int; v_max int; v_bal int; v_premium boolean;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select xp_balance into v_bal from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'هذا الحساب محظور'; end if;
  select value into w from public.settings where key = 'wheel';
  v_premium:=public.chat_premium_status(uid);
  v_free := coalesce((w->>'free_per_day')::int, 0)+case when v_premium then 1 else 0 end;
  v_max := coalesce((w->>'max_per_day')::int, 1)+case when v_premium then 1 else 0 end;
  select count(*) into v_today from public.wheel_spins where user_id = uid and created_at >= public.day_start(public.app_today());
  if v_today >= v_max then raise exception 'استنفدت محاولاتك اليومية'; end if;
  if v_today >= v_free then
    v_cost := coalesce((w->>'cost')::int, 0);
    if v_bal < v_cost then raise exception 'رصيد النقاط غير كافٍ لشراء محاولة'; end if;
  end if;

  select sum((x->>'weight')::numeric * case when v_premium and coalesce((x->>'xp')::int,0)>0 then 1.5 else 1 end) into v_total from jsonb_array_elements(w->'prizes') x;
  if v_total is null or v_total <= 0 then raise exception 'إعدادات العجلة غير صحيحة'; end if;
  v_r := random() * v_total;
  for prize in select * from jsonb_array_elements(w->'prizes') loop
    v_acc := v_acc + (prize->>'weight')::numeric * case when v_premium and coalesce((prize->>'xp')::int,0)>0 then 1.5 else 1 end;
    if v_r < v_acc then v_prize := prize; exit; end if;
  end loop;
  if v_prize is null then v_prize := (w->'prizes') -> (jsonb_array_length(w->'prizes') - 1); end if;

  insert into public.wheel_spins(user_id, cost, prize_label, prize_xp)
  values (uid, v_cost, v_prize->>'label', (v_prize->>'xp')::int * case when v_premium then 2 else 1 end);
  if v_cost > 0 then
    perform public.ledger(uid, -v_cost, 'wheel_cost', 'محاولة عجلة الحظ', 'wheel', null, null, null, false, false);
  end if;
  if (v_prize->>'xp')::int > 0 then
    perform public.ledger(uid, (v_prize->>'xp')::int, 'wheel', 'جائزة عجلة الحظ', 'wheel', null, null, null, true, true);
  end if;
  return jsonb_build_object('label', v_prize->>'label', 'xp', (v_prize->>'xp')::int * case when v_premium then 2 else 1 end, 'cost', v_cost,
                            'spins_left', v_max - v_today - 1);
end $$;
create or replace function public.buy_product_quote(p_product uuid,p_expected integer) returns jsonb
language plpgsql security definer set search_path=public as $$
declare price integer;
begin
  perform 1 from profiles where id=auth.uid() and not banned for update;
  if not found then raise exception 'غير مصرح'; end if;
  select premium_price(p.price,auth.uid()) into price from products p where p.id=p_product and p.active for update;
  if not found or price is distinct from p_expected then raise exception 'تغير السعر، أعد فتح المتجر'; end if;
  return buy_product(p_product);
end $$;
create or replace function public.buy_cosmetic_quote(p_code text,p_list integer,p_expected integer) returns void
language plpgsql security definer set search_path=public as $$
begin
  if premium_price(p_list,auth.uid()) is distinct from p_expected then raise exception 'تغير السعر، أعد فتح المتجر'; end if;
  perform buy_cosmetic(p_code,p_list);
end $$;
revoke all on function public.buy_product_quote(uuid,integer),public.buy_cosmetic_quote(text,integer,integer),
 public.forward_chat_message(bigint,uuid),public.hide_chat_message(bigint) from public,anon;
grant execute on function public.buy_product_quote(uuid,integer),public.buy_cosmetic_quote(text,integer,integer),
 public.forward_chat_message(bigint,uuid),public.hide_chat_message(bigint) to authenticated;
revoke all on function public.premium_price(integer,uuid),public.set_direct_preference(boolean),public.my_direct_preference(),
 public.can_direct_chat(uuid),public.send_message(uuid,text,text,bigint),public.heart_message(bigint),
 public.publish_chat_note(text,text,text),public.buy_chat_bubble(text,integer),public.equip_chat_bubble(text),
 public.chat_bubble_styles(uuid,uuid[]),public.admin_price_chat_bubble(text,integer,boolean),
 public.admin_bulk_award(uuid[],boolean,integer,integer,text,uuid) from public,anon;
grant execute on function public.premium_price(integer,uuid),public.set_direct_preference(boolean),public.my_direct_preference(),
 public.can_direct_chat(uuid),public.send_message(uuid,text,text,bigint),public.heart_message(bigint),
 public.publish_chat_note(text,text,text),public.buy_chat_bubble(text,integer),public.equip_chat_bubble(text),
 public.chat_bubble_styles(uuid,uuid[]),public.admin_price_chat_bubble(text,integer,boolean),
 public.admin_bulk_award(uuid[],boolean,integer,integer,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
