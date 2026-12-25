-- ZAIN7 HUB 6.5. Apply after 0029.
begin;
alter table public.chat_messages add column if not exists image_views smallint not null default 0
  check(image_views in (0,1,2));
create table public.chat_limited_images (
  message_id bigint primary key references public.chat_messages(id) on delete cascade,
  object_path text not null
);
create table public.chat_image_receipts (
  message_id bigint references public.chat_messages(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  views integer not null default 0, primary key(message_id,user_id)
);
create table public.chat_read_cursors (
  room_id uuid references public.chat_rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  message_id bigint references public.chat_messages(id) on delete cascade,
  updated_at timestamptz not null default now(), primary key(room_id,user_id)
);
alter table public.chat_limited_images enable row level security;
alter table public.chat_image_receipts enable row level security;
alter table public.chat_read_cursors enable row level security;
revoke all on public.chat_limited_images,public.chat_image_receipts,public.chat_read_cursors from anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chat-once','chat-once',false,3145728,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do nothing;
create policy chat_once_upload on storage.objects for insert to authenticated with check
  (bucket_id='chat-once' and (storage.foldername(name))[1]=auth.uid()::text);
create function public.send_limited_image(p_room uuid,p_path text,p_views integer,p_reply bigint default null)
returns bigint language plpgsql security definer set search_path=public as $$
declare mid bigint;
begin
  if auth.uid() is null or p_views is null or p_views not in (1,2)
    or split_part(p_path,'/',1) is distinct from auth.uid()::text
    or not exists(select 1 from storage.objects where bucket_id='chat-once' and name=p_path)
    then raise exception 'الصورة غير صالحة'; end if;
  mid:=send_message(p_room,'📷 صورة محدودة المشاهدة',null,p_reply);
  update chat_messages set image_views=p_views where id=mid;
  insert into chat_limited_images values(mid,p_path);
  return mid;
end $$;
create function public.claim_chat_image(p_message bigint) returns text
language plpgsql security definer set search_path=public as $$
declare m chat_messages%rowtype; path text; n integer;
begin
  select * into m from chat_messages where id=p_message and not deleted;
  if not found or not room_access(m.room_id) or m.image_views not in (1,2)
    then raise exception 'الصورة غير متاحة'; end if;
  select object_path into path from chat_limited_images where message_id=p_message;
  if path is null then raise exception 'الصورة غير متاحة'; end if;
  if m.user_id<>auth.uid() then
    insert into chat_image_receipts values(p_message,auth.uid(),0) on conflict do nothing;
    update chat_image_receipts set views=views+1
      where message_id=p_message and user_id=auth.uid() and views<m.image_views returning views into n;
    if not found then raise exception 'انتهت مرات المشاهدة'; end if;
  end if;
  return path;
end $$;
create function public.mark_chat_read(p_room uuid,p_message bigint) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not room_access(p_room) or not exists(select 1 from chat_messages where id=p_message and room_id=p_room)
    then raise exception 'رسالة غير متاحة'; end if;
  insert into chat_read_cursors(room_id,user_id,message_id) values(p_room,auth.uid(),p_message)
  on conflict(room_id,user_id) do update set message_id=greatest(chat_read_cursors.message_id,excluded.message_id),updated_at=now();
end $$;
create function public.chat_read_markers(p_room uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('message_id',c.message_id,'user_id',p.id,
    'name',coalesce(p.display_name,p.username),'avatar_url',p.avatar_url)), '[]'::jsonb)
  from chat_read_cursors c join profiles p on p.id=c.user_id
  where c.room_id=p_room and c.user_id<>auth.uid() and room_access(p_room)
$$;

alter table public.chat_stickers add column market_only boolean not null default false;
create table public.sticker_listings (
  id uuid primary key default gen_random_uuid(), seller_id uuid not null references profiles(id),
  title text not null check(char_length(title) between 1 and 60),
  price integer not null check(price between 1 and 1000000), active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.sticker_listing_items (
  listing_id uuid references sticker_listings(id) on delete cascade,
  sticker_id uuid references chat_stickers(id), primary key(listing_id,sticker_id)
);
create table public.sticker_licenses (
  user_id uuid references profiles(id), sticker_id uuid references chat_stickers(id),
  primary key(user_id,sticker_id)
);
create table public.sticker_purchases (
  listing_id uuid references sticker_listings(id), buyer_id uuid references profiles(id),
  price integer not null, created_at timestamptz not null default now(), primary key(listing_id,buyer_id)
);
alter table public.sticker_listings enable row level security;
alter table public.sticker_listing_items enable row level security;
alter table public.sticker_licenses enable row level security;
alter table public.sticker_purchases enable row level security;
revoke all on public.sticker_listings,public.sticker_listing_items,public.sticker_licenses,public.sticker_purchases from anon,authenticated;
create function public.can_use_sticker(p_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from chat_stickers s where s.id=p_id and s.active
    and (not s.premium or chat_premium_status()) and
    (not s.market_only or s.owner_id=auth.uid() or exists(select 1 from sticker_licenses l where l.user_id=auth.uid() and l.sticker_id=s.id)))
$$;
create or replace function public.send_chat_sticker(p_room uuid,p_sticker uuid,p_reply bigint default null) returns bigint
language plpgsql security definer set search_path=public as $$
declare mid bigint;
begin
  if not can_use_sticker(p_sticker) then raise exception 'الملصق غير متاح'; end if;
  mid:=send_message(p_room,'ملصق',null,p_reply);
  update chat_messages set sticker_id=p_sticker,body='' where id=mid;
  return mid;
end $$;
create function public.my_chat_stickers() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(to_jsonb(s) order by s.label),'[]'::jsonb) from chat_stickers s where can_use_sticker(s.id)
$$;
create function public.list_sticker_pack(p_title text,p_price integer,p_ids uuid[]) returns uuid
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); lid uuid; n integer:=cardinality(p_ids);
begin
  if not chat_premium_status() or not exists(select 1 from profiles where id=u and not banned)
    or n is null or not (n=1 or n between 5 and 30) or p_price is null or p_price not between 1 and 1000000
    or char_length(trim(coalesce(p_title,''))) not between 1 and 60
    or (select count(distinct x) from unnest(p_ids) x)<>n
    or (select count(*) from chat_stickers where id=any(p_ids) and owner_id=u and active and object_path is not null)<>n
    then raise exception 'يلزم اشتراك مميز وملصق واحد أو خمسة ملصقات على الأقل من صنعك'; end if;
  insert into sticker_listings(seller_id,title,price) values(u,trim(p_title),p_price) returning id into lid;
  insert into sticker_listing_items select lid,x from unnest(p_ids) x;
  update chat_stickers set market_only=true where id=any(p_ids);
  return lid;
end $$;
create function public.sticker_market() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'price',l.price,'seller_id',l.seller_id,
    'seller',p.username,'bought',exists(select 1 from sticker_purchases b where b.listing_id=l.id and b.buyer_id=auth.uid()),
    'items',(select coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) from sticker_listing_items i join chat_stickers s on s.id=i.sticker_id where i.listing_id=l.id))
    order by l.created_at desc),'[]'::jsonb)
  from sticker_listings l join profiles p on p.id=l.seller_id where l.active
$$;
create function public.buy_sticker_pack(p_id uuid,p_price integer) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); l sticker_listings%rowtype;
begin
  select * into l from sticker_listings where id=p_id and active for update;
  if not found or u is null or l.seller_id=u or l.price is distinct from p_price
    or not exists(select 1 from profiles where id=u and not banned)
    or not exists(select 1 from profiles where id=l.seller_id and not banned)
    or exists(select 1 from sticker_purchases where listing_id=p_id and buyer_id=u)
    then raise exception 'الشراء غير متاح'; end if;
  perform ledger(u,-l.price,'sticker_purchase','شراء '||l.title,'sticker',l.id::text,null,u,false,false);
  perform ledger(l.seller_id,l.price,'sticker_sale','بيع '||l.title,'sticker',l.id::text,null,u,false,false);
  insert into sticker_purchases(listing_id,buyer_id,price) values(p_id,u,l.price);
  insert into sticker_licenses select u,sticker_id from sticker_listing_items where listing_id=p_id on conflict do nothing;
end $$;

-- A shared cinema room and its live session.
insert into chat_rooms(id,name,description,icon,slow_mode_seconds,sort)
values('00000000-0000-4000-8000-000000000065','السينيما','مشاهدة مشتركة','🎬',3,999)
on conflict(id) do nothing;
create table public.cinema_session (
  singleton boolean primary key default true check(singleton), host_id uuid references profiles(id),
  source text check(source in ('youtube','device')), video_id text,
  playing boolean not null default false, position_seconds integer not null default 0,
  changed_at timestamptz not null default now(), heartbeat timestamptz not null default now(),
  session_id uuid not null default gen_random_uuid()
);
create table public.cinema_viewers (
  user_id uuid primary key references profiles(id) on delete cascade, seen_at timestamptz not null default now()
);
alter table public.cinema_session enable row level security;
alter table public.cinema_viewers enable row level security;
revoke all on public.cinema_session,public.cinema_viewers from anon,authenticated;
create function public.cinema_start(p_source text,p_video text default null) returns uuid
language plpgsql security definer set search_path=public as $$
declare sid uuid:=gen_random_uuid();
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) or p_source not in ('youtube','device')
    or (p_source='youtube' and (p_video is null or p_video !~ '^[A-Za-z0-9_-]{11}$'))
    then raise exception 'مصدر غير صالح'; end if;
  perform pg_advisory_xact_lock(650065);
  if exists(select 1 from cinema_session where heartbeat>now()-interval '90 seconds' and host_id<>auth.uid())
    then raise exception 'يوجد بث نشط بالفعل'; end if;
  insert into cinema_session values(true,auth.uid(),p_source,p_video,true,0,now(),now(),sid)
  on conflict(singleton) do update set host_id=excluded.host_id,source=excluded.source,video_id=excluded.video_id,
    playing=true,position_seconds=0,changed_at=now(),heartbeat=now(),session_id=sid;
  return sid;
end $$;
create function public.cinema_update(p_session uuid,p_playing boolean,p_position integer) returns void
language plpgsql security definer set search_path=public as $$
begin
  update cinema_session set playing=p_playing,position_seconds=greatest(0,least(coalesce(p_position,0),86400)),
    changed_at=now(),heartbeat=now() where host_id=auth.uid() and session_id=p_session;
  if not found then raise exception 'البث غير متاح'; end if;
end $$;
create function public.cinema_heartbeat(p_session uuid default null) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) then raise exception 'غير مصرح'; end if;
  insert into cinema_viewers values(auth.uid(),now()) on conflict(user_id) do update set seen_at=now();
  update cinema_session set heartbeat=now() where host_id=auth.uid() and session_id=p_session;
end $$;
create function public.cinema_stop(p_session uuid) returns void
language plpgsql security definer set search_path=public as $$
begin delete from cinema_session where host_id=auth.uid() and session_id=p_session; end $$;
create function public.cinema_state() returns jsonb language sql stable security definer set search_path=public as $$
  select case when exists(select 1 from profiles where id=auth.uid() and not banned) then
    jsonb_build_object('session',(select to_jsonb(s) from cinema_session s where heartbeat>now()-interval '90 seconds'),
      'viewers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(p.display_name,p.username))),'[]'::jsonb)
        from cinema_viewers v join profiles p on p.id=v.user_id where v.seen_at>now()-interval '45 seconds'))
    else null end
$$;

alter function public.get_academy() rename to get_academy_60;
revoke all on function public.get_academy_60() from public,anon,authenticated;
create function public.get_academy() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare rows jsonb;
begin
  select coalesce(jsonb_agg(e.value || jsonb_build_object(
    'reader_count',(select count(*) from academy_lesson_views v where v.lesson_id=(e.value->>'id')::uuid),
    'homework_count',(select count(*) from homework h where h.lesson_id=(e.value->>'id')::uuid)
  ) order by e.ordinality),'[]'::jsonb) into rows from jsonb_array_elements(get_academy_60()) with ordinality e;
  return rows;
end $$;
revoke all on function public.send_limited_image(uuid,text,integer,bigint),public.claim_chat_image(bigint),
  public.mark_chat_read(uuid,bigint),public.chat_read_markers(uuid),public.can_use_sticker(uuid),
  public.my_chat_stickers(),public.list_sticker_pack(text,integer,uuid[]),public.sticker_market(),
  public.buy_sticker_pack(uuid,integer),public.cinema_start(text,text),public.cinema_update(uuid,boolean,integer),
  public.cinema_heartbeat(uuid),public.cinema_stop(uuid),public.cinema_state(),public.get_academy() from public,anon;
grant execute on function public.send_limited_image(uuid,text,integer,bigint),public.claim_chat_image(bigint),
  public.mark_chat_read(uuid,bigint),public.chat_read_markers(uuid),public.can_use_sticker(uuid),
  public.my_chat_stickers(),public.list_sticker_pack(text,integer,uuid[]),public.sticker_market(),
  public.buy_sticker_pack(uuid,integer),public.cinema_start(text,text),public.cinema_update(uuid,boolean,integer),
  public.cinema_heartbeat(uuid),public.cinema_stop(uuid),public.cinema_state(),public.get_academy() to authenticated;
notify pgrst,'reload schema';
commit;
