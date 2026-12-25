-- ZAIN7 HUB 7.1. Apply after 0033.
begin;
alter table sticker_listings add column stock_total integer not null default 1 check(stock_total between 1 and 99),
  add column stock_sold integer not null default 0 check(stock_sold between 0 and 99);
-- Preserve prior purchases. Old offers with purchases are treated as sold out.
update sticker_listings l set stock_total=least(99,greatest(1,(select count(*)::integer from sticker_purchases b where b.listing_id=l.id))),
  stock_sold=least(99,(select count(*)::integer from sticker_purchases b where b.listing_id=l.id));
create table public.sticker_sale_registry (
  sticker_id uuid primary key references chat_stickers(id), listing_id uuid not null references sticker_listings(id)
);
insert into sticker_sale_registry(sticker_id,listing_id)
  select distinct on(i.sticker_id) i.sticker_id,i.listing_id from sticker_listing_items i
  join sticker_listings l on l.id=i.listing_id order by i.sticker_id,l.created_at,l.id;
update sticker_listings l set active=false where exists(
  select 1 from sticker_listing_items i join sticker_sale_registry r on r.sticker_id=i.sticker_id
  where i.listing_id=l.id and r.listing_id<>l.id);
alter table sticker_sale_registry enable row level security;
revoke all on sticker_sale_registry from anon,authenticated;
create or replace function public.can_use_sticker(p_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from chat_stickers s where s.id=p_id and s.active
    and (not s.premium or chat_premium_status())
    and (not s.market_only or exists(select 1 from sticker_licenses l where l.user_id=auth.uid() and l.sticker_id=s.id)))
$$;
create function public.list_sticker_pack_v71(p_title text,p_price integer,p_ids uuid[],p_stock integer)
returns uuid language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); lid uuid; n integer:=cardinality(p_ids);
begin
  if not chat_premium_status() or not exists(select 1 from profiles where id=u and not banned)
    or n is null or not (n=1 or n between 5 and 15)
    or p_price is null or p_price not between 1 and 1000000 or p_stock is null or p_stock not between 1 and 99
    or char_length(trim(coalesce(p_title,''))) not between 1 and 60
    or (select count(distinct x) from unnest(p_ids) x)<>n
    or (select count(*) from chat_stickers where id=any(p_ids) and owner_id=u and active and object_path is not null)<>n
    then raise exception 'اختر ملصقاً واحداً أو 5 إلى 15 ملصقاً بسعر وكمية صالحين'; end if;
  if exists(select 1 from sticker_sale_registry where sticker_id=any(p_ids))
    then raise exception 'لا يمكن عرض الملصق نفسه للبيع مرة أخرى'; end if;
  insert into sticker_listings(seller_id,title,price,stock_total) values(u,trim(p_title),p_price,p_stock) returning id into lid;
  insert into sticker_listing_items select lid,x from unnest(p_ids) x;
  insert into sticker_sale_registry select x,lid from unnest(p_ids) x;
  update chat_stickers set market_only=true where id=any(p_ids);
  return lid;
end $$;
create or replace function public.list_sticker_pack(p_title text,p_price integer,p_ids uuid[]) returns uuid
language sql security definer set search_path=public as $$
  select list_sticker_pack_v71(p_title,p_price,p_ids,1)
$$;
create function public.create_shaped_sticker_v71(p_label text,p_path text,p_shape text,p_price integer,p_stock integer)
returns uuid language plpgsql security definer set search_path=public as $$
declare sid uuid;
begin
  sid:=create_shaped_sticker(p_label,p_path,p_shape,null);
  if p_price is not null then perform list_sticker_pack_v71(p_label,p_price,array[sid],p_stock); end if;
  return sid;
end $$;
create or replace function public.buy_sticker_pack(p_id uuid,p_price integer) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); l sticker_listings%rowtype;
begin
  select * into l from sticker_listings where id=p_id and active for update;
  if not found or u is null or l.seller_id=u or l.price is distinct from p_price or l.stock_sold>=l.stock_total
    or not exists(select 1 from profiles where id=u and not banned)
    or not exists(select 1 from profiles where id=l.seller_id and not banned)
    or exists(select 1 from sticker_purchases where listing_id=p_id and buyer_id=u)
    or exists(select 1 from sticker_listing_items i join chat_stickers s on s.id=i.sticker_id where i.listing_id=p_id and not s.active)
    then raise exception 'العرض غير متاح أو نفدت النسخ'; end if;
  perform ledger(u,-l.price,'sticker_purchase','شراء '||l.title,'sticker',l.id::text,null,u,false,false);
  perform ledger(l.seller_id,l.price,'sticker_sale','بيع '||l.title,'sticker',l.id::text,null,u,false,false);
  insert into sticker_purchases values(p_id,u,l.price,now());
  insert into sticker_licenses select u,sticker_id from sticker_listing_items where listing_id=p_id on conflict do nothing;
  update sticker_listings set stock_sold=stock_sold+1 where id=p_id;
end $$;
create function public.my_created_stickers() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('listed',exists(select 1 from sticker_sale_registry r where r.sticker_id=s.id))
    order by s.label),'[]'::jsonb) from chat_stickers s where s.owner_id=auth.uid() and s.active
$$;
create or replace function public.sticker_market() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'price',l.price,'seller_id',l.seller_id,
    'seller',p.username,'stock_total',l.stock_total,'remaining',l.stock_total-l.stock_sold,
    'bought',exists(select 1 from sticker_purchases b where b.listing_id=l.id and b.buyer_id=auth.uid()),
    'items',(select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) from sticker_listing_items i
      join chat_stickers s on s.id=i.sticker_id where i.listing_id=l.id and s.active))
    order by l.created_at desc),'[]'::jsonb)
  from sticker_listings l join profiles p on p.id=l.seller_id where l.active
$$;
create or replace function public.my_sticker_collections() returns jsonb
language sql stable security definer set search_path=public as $$
  with groups as (
    select 'all'::text id,'كل المتاح'::text name,0 sort,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from chat_stickers s where can_use_sticker(s.id)),'[]'::jsonb) items
    union all select 'system','الأساسية',1,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from chat_stickers s where s.owner_id is null and can_use_sticker(s.id)),'[]'::jsonb)
    union all select 'mine','من صنعي',2,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from chat_stickers s where s.owner_id=auth.uid() and can_use_sticker(s.id)),'[]'::jsonb)
    union all select 'personal:'||p.id,p.name,3,coalesce((select jsonb_agg(to_jsonb(s) order by i.position)
      from personal_sticker_pack_items i join chat_stickers s on s.id=i.sticker_id
      where i.pack_id=p.id and can_use_sticker(s.id)),'[]'::jsonb) from personal_sticker_packs p where p.user_id=auth.uid()
    union all select 'bought:'||l.id,l.title,4,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from sticker_listing_items i join chat_stickers s on s.id=i.sticker_id
      where i.listing_id=l.id and can_use_sticker(s.id)),'[]'::jsonb)
      from sticker_purchases b join sticker_listings l on l.id=b.listing_id where b.buyer_id=auth.uid()
    union all select 'market','المعروضة للبيع',5,coalesce((select jsonb_agg(to_jsonb(s) ||
      jsonb_build_object('locked',not can_use_sticker(s.id)) order by s.label)
      from chat_stickers s where s.active and exists(select 1 from sticker_sale_registry r join sticker_listings l on l.id=r.listing_id
        where r.sticker_id=s.id and l.active and l.stock_sold<l.stock_total)),'[]'::jsonb)
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'items',items) order by sort,name),'[]'::jsonb)
  from groups where auth.uid() is not null and (sort in (0,3) or jsonb_array_length(items)>0)
$$;
-- Notify members once when a new broadcast starts.
create or replace function public.cinema_start(p_source text,p_video text default null) returns uuid
language plpgsql security definer set search_path=public as $$
declare sid uuid:=gen_random_uuid(); old_id uuid; old_beat timestamptz; host_name text;
begin
  select coalesce(display_name,username) into host_name from profiles where id=auth.uid() and not banned and level>=15;
  if not found then raise exception 'بدء البث متاح من المستوى 15'; end if;
  if p_source is null or p_source not in ('youtube','device')
    or (p_source='youtube' and (p_video is null or p_video !~ '^[A-Za-z0-9_-]{11}$'))
    then raise exception 'مصدر غير صالح'; end if;
  perform pg_advisory_xact_lock(650065);
  select session_id,heartbeat into old_id,old_beat from cinema_session;
  if old_id is not null and old_beat>now()-interval '90 seconds' then raise exception 'يوجد بث نشط بالفعل'; end if;
  if old_id is not null then perform cinema_settle(old_id); end if;
  insert into cinema_session values(true,auth.uid(),p_source,p_video,true,0,now(),now(),sid)
  on conflict(singleton) do update set host_id=excluded.host_id,source=excluded.source,video_id=excluded.video_id,
    playing=true,position_seconds=0,changed_at=now(),heartbeat=now(),session_id=sid;
  insert into cinema_runs(id,host_id) values(sid,auth.uid());
  insert into cinema_watch(run_id,user_id) values(sid,auth.uid());
  insert into notifications(user_id,kind,title,body,link)
    select id,'cinema_live','السينيما بدأت',host_name||' بدأ بث السينيما','/cinema' from profiles where not banned;
  return sid;
end $$;
alter table cinema_watch add column active boolean not null default false;
create or replace function public.cinema_tick(p_session uuid default null,p_visible boolean default true) returns void
language plpgsql security definer set search_path=public as $$
declare s cinema_session%rowtype; prev timestamptz; was_active boolean; delta integer:=0;
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) then raise exception 'غير مصرح'; end if;
  perform pg_advisory_xact_lock(650065);
  select * into s from cinema_session;
  if not found then return; end if;
  if s.heartbeat<=now()-interval '90 seconds' then
    perform cinema_settle(s.session_id);delete from cinema_session where session_id=s.session_id;return;
  end if;
  if p_session is distinct from s.session_id then return; end if;
  select last_tick,active into prev,was_active from cinema_watch where run_id=p_session and user_id=auth.uid() for update;
  if prev is not null and was_active and p_visible and s.playing then
    delta:=greatest(0,least(20,floor(extract(epoch from now()-prev))::integer));
  end if;
  insert into cinema_watch(run_id,user_id,seconds,last_tick,active) values(p_session,auth.uid(),delta,now(),true)
  on conflict(run_id,user_id) do update set seconds=cinema_watch.seconds+excluded.seconds,last_tick=now(),active=true;
  if s.host_id=auth.uid() then
    update cinema_session set heartbeat=now() where session_id=p_session;
    update cinema_runs set host_seconds=host_seconds+delta where id=p_session;
  end if;
end $$;
create function public.cinema_leave(p_session uuid) returns void
language plpgsql security definer set search_path=public as $$
declare s cinema_session%rowtype; w cinema_watch%rowtype; delta integer:=0;
begin
  perform pg_advisory_xact_lock(650065);
  select * into s from cinema_session where session_id=p_session;
  if not found then return; end if;
  select * into w from cinema_watch where run_id=p_session and user_id=auth.uid() for update;
  if not found or not w.active then return; end if;
  if s.playing then delta:=greatest(0,least(20,floor(extract(epoch from now()-w.last_tick))::integer)); end if;
  update cinema_watch set seconds=seconds+delta,active=false,last_tick=now()
    where run_id=p_session and user_id=auth.uid();
  if s.host_id=auth.uid() then
    update cinema_runs set host_seconds=host_seconds+delta where id=p_session;
    perform cinema_settle(p_session);
    delete from cinema_session where session_id=p_session;
  end if;
end $$;
create function public.cinema_live_status() returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and not banned)
    and exists(select 1 from cinema_session where heartbeat>now()-interval '90 seconds')
$$;
create or replace function public.cinema_state() returns jsonb language sql stable security definer set search_path=public as $$
  select case when exists(select 1 from profiles where id=auth.uid() and not banned) then
    jsonb_build_object('session',(select to_jsonb(s) from cinema_session s where heartbeat>now()-interval '90 seconds'),
      'viewers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(p.display_name,p.username))),'[]'::jsonb)
      from profiles p where not p.banned and exists(select 1 from cinema_session s where s.heartbeat>now()-interval '90 seconds'
        and (s.host_id=p.id or exists(select 1 from cinema_watch w where w.run_id=s.session_id and w.user_id=p.id
          and w.active and w.last_tick>now()-interval '35 seconds')))))
    else null end
$$;
create or replace function public.notify_mentions() returns trigger
language plpgsql security definer set search_path=public as $$
declare n integer; host_id uuid;
begin
  if new.room_id='00000000-0000-4000-8000-000000000065' then
    if new.body ~* '(^|[[:space:]])@(all|الكل)([[:space:]،,!?؟:]|$)' then
      select s.host_id into host_id from cinema_session s where s.heartbeat>now()-interval '90 seconds';
      if host_id is distinct from new.user_id then raise exception 'تاغ الجميع متاح للمضيف'; end if;
      insert into chat_everyone_clock values(new.room_id,now()) on conflict(room_id) do update set last_at=excluded.last_at
        where chat_everyone_clock.last_at<now()-interval '1 hour';
      get diagnostics n=row_count;
      if n=0 then raise exception 'انتظر ساعة بين تاغات الجميع'; end if;
      insert into notifications(user_id,kind,title,body,link)
      select w.user_id,'chat_mention','تاغ في السينيما',left(new.body,60),'/cinema'
        from cinema_watch w join cinema_session s on s.session_id=w.run_id
        where w.active and w.last_tick>now()-interval '35 seconds' and w.user_id<>new.user_id;
    end if;
    insert into notifications(user_id,kind,title,body,link)
      select p.id,'chat_mention','ذكرك أحدهم في السينيما',left(new.body,60),'/cinema' from profiles p
      where p.id<>new.user_id and not p.banned and lower(p.username) in
        (select lower(rtrim(m[1],'.')) from regexp_matches(new.body,'@([^[:space:]@،,!?؟:]+)','g') m) limit 5;
    return new;
  end if;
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
revoke all on function public.list_sticker_pack_v71(text,integer,uuid[],integer),
  public.create_shaped_sticker_v71(text,text,text,integer,integer),public.my_created_stickers(),public.cinema_leave(uuid),public.cinema_live_status() from public,anon;
grant execute on function public.list_sticker_pack_v71(text,integer,uuid[],integer),
  public.create_shaped_sticker_v71(text,text,text,integer,integer),public.my_created_stickers(),public.cinema_leave(uuid),public.cinema_live_status() to authenticated;
notify pgrst,'reload schema';
commit;
