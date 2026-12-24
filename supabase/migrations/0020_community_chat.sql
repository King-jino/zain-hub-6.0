-- Community chat 4.0. Apply after 0019.
begin;
alter table public.chat_rooms add column if not exists owner_id uuid references public.profiles(id);
alter table public.chat_rooms add column if not exists visibility text not null default 'public' check(visibility in ('public','private'));
alter table public.chat_rooms add column if not exists is_direct boolean not null default false;
create table if not exists public.chat_direct_pairs (
  first_id uuid references public.profiles(id) on delete cascade, second_id uuid references public.profiles(id) on delete cascade,
  room_id uuid not null unique references public.chat_rooms(id) on delete cascade, primary key(first_id,second_id), check(first_id<second_id)
);
alter table public.chat_direct_pairs enable row level security;
revoke all on public.chat_direct_pairs from anon,authenticated;
create table if not exists public.chat_user_blocks (
  user_id uuid references public.profiles(id) on delete cascade, blocked_id uuid references public.profiles(id) on delete cascade,
  primary key(user_id,blocked_id), check(user_id<>blocked_id)
);
alter table public.chat_user_blocks enable row level security;
revoke all on public.chat_user_blocks from anon,authenticated;
create or replace function public.chat_pair_blocked(a uuid,b uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from chat_user_blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a))
$$;
create or replace function public.set_chat_block(p_user uuid,p_block boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned) or p_user=auth.uid()
    or not exists(select 1 from profiles where id=p_user) then raise exception 'عضو غير صالح'; end if;
  if p_block then insert into chat_user_blocks values(auth.uid(),p_user) on conflict do nothing;
  else delete from chat_user_blocks where user_id=auth.uid() and blocked_id=p_user; end if;
end $$;
create or replace function public.my_chat_blocks() returns table(user_id uuid,username text)
language sql stable security definer set search_path=public as $$
  select p.id,p.username from chat_user_blocks b join profiles p on p.id=b.blocked_id where b.user_id=auth.uid()
$$;
create table if not exists public.room_members (
  room_id uuid references public.chat_rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role text not null default 'member' check(role in ('member','moderator')),
  primary key(room_id,user_id)
);
create table if not exists public.room_blocks (
  room_id uuid references public.chat_rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  until_at timestamptz not null, reason text, primary key(room_id,user_id)
);
create or replace function public.room_access(p_room uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path=public as $$
  select p_user is not null and exists(select 1 from profiles where id=p_user and not banned)
    and exists(select 1 from chat_rooms r where r.id=p_room and r.active
      and not exists(select 1 from room_blocks b where b.room_id=r.id and b.user_id=p_user and b.until_at>now())
      and (not r.is_direct or not exists(select 1 from chat_direct_pairs d where d.room_id=r.id and chat_pair_blocked(d.first_id,d.second_id)))
      and (r.visibility='public' or r.owner_id=p_user or exists(select 1 from room_members m where m.room_id=r.id and m.user_id=p_user)
        or (not r.is_direct and exists(select 1 from profiles p where p.id=p_user and p.role='admin'))))
$$;
create or replace function public.room_manage(p_room uuid, p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path=public as $$
  select p_user is not null and not exists(select 1 from chat_rooms where id=p_room and is_direct) and exists(select 1 from profiles where id=p_user and not banned)
    and (exists(select 1 from profiles where id=p_user and role='admin')
      or exists(select 1 from chat_rooms where id=p_room and owner_id=p_user)
      or exists(select 1 from room_members where room_id=p_room and user_id=p_user and role='moderator'))
$$;
alter table public.room_members enable row level security;
alter table public.room_blocks enable row level security;
revoke all on public.room_members,public.room_blocks from anon,authenticated;
drop policy if exists rooms_read on public.chat_rooms;
create policy rooms_read on public.chat_rooms for select to authenticated using
  (public.room_access(id) or ((public.is_admin() or owner_id=auth.uid()) and not is_direct));
drop policy if exists rooms_admin on public.chat_rooms;
create policy rooms_admin on public.chat_rooms for all to authenticated using(public.is_admin() and not is_direct)
  with check(public.is_admin() and not is_direct);
drop policy if exists msgs_read on public.chat_messages;
create policy msgs_read on public.chat_messages for select to authenticated using (public.room_access(room_id));
drop policy if exists reactions_read on public.chat_reactions;
create policy reactions_read on public.chat_reactions for select to authenticated using
  (exists(select 1 from public.chat_messages m where m.id=message_id and public.room_access(m.room_id)));

create or replace function public.create_community_room(p_name text,p_description text,p_icon text,p_private boolean) returns uuid
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; r uuid;
begin
  select * into p from profiles where id=u and not banned for update;
  if not found or (p.role<>'admin' and p.level<5) then raise exception 'إنشاء الغرف متاح من المستوى 5'; end if;
  if p.role<>'admin' and (select count(*) from chat_rooms where owner_id=u and active)>=3 then raise exception 'الحد الأقصى ثلاث غرف نشطة'; end if;
  if char_length(trim(p_name)) not between 2 and 40 or char_length(coalesce(p_description,''))>160 then raise exception 'بيانات الغرفة غير صالحة'; end if;
  insert into chat_rooms(name,description,icon,owner_id,visibility) values(trim(p_name),nullif(trim(p_description),''),left(coalesce(nullif(p_icon,''),'💬'),8),u,
    case when p_private then 'private' else 'public' end) returning id into r;
  insert into room_members(room_id,user_id) values(r,u);
  return r;
end $$;
create or replace function public.open_direct_chat(p_user uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); a uuid; b uuid; r uuid;
begin
  if u is null or u=p_user or not exists(select 1 from profiles where id=u and not banned)
    or not exists(select 1 from profiles where id=p_user and not banned) or chat_pair_blocked(u,p_user) then raise exception 'المحادثة غير متاحة'; end if;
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
create or replace function public.update_community_room(p_room uuid,p_name text,p_description text,p_icon text,p_active boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not room_manage(p_room) or exists(select 1 from chat_rooms where id=p_room and is_direct) then raise exception 'غير مصرح'; end if;
  if char_length(trim(p_name)) not between 2 and 40 or char_length(coalesce(p_description,''))>160 then raise exception 'بيانات غير صالحة'; end if;
  update chat_rooms set name=trim(p_name),description=nullif(trim(p_description),''),icon=left(coalesce(nullif(p_icon,''),'💬'),8),active=p_active where id=p_room;
end $$;
create or replace function public.direct_chat_peer(p_room uuid) returns text
language sql stable security definer set search_path=public as $$
  select p.username from chat_direct_pairs d join profiles p on p.id=case when d.first_id=auth.uid() then d.second_id else d.first_id end
  where d.room_id=p_room and auth.uid() in (d.first_id,d.second_id)
$$;
create or replace function public.room_member_action(p_room uuid,p_user uuid,p_action text,p_minutes integer default 60) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); owner uuid; target_role text;
begin
  if exists(select 1 from chat_rooms where id=p_room and is_direct) then raise exception 'المحادثة الخاصة لا تدعم إدارة الأعضاء'; end if;
  select owner_id into owner from chat_rooms where id=p_room and active for update;
  if not found then raise exception 'الغرفة غير متاحة'; end if;
  if p_action='join' then
    if p_user is distinct from u or not room_access(p_room,u) then raise exception 'غير مصرح'; end if;
    insert into room_members(room_id,user_id) values(p_room,u) on conflict do nothing; return;
  elsif p_action='leave' then
    if p_user is distinct from u or u=owner then raise exception 'لا يمكن للمالك مغادرة غرفته'; end if;
    delete from room_members where room_id=p_room and user_id=u; return;
  end if;
  if not room_manage(p_room,u) or p_user=u or p_user=owner or not exists(select 1 from profiles where id=p_user and not banned and role<>'admin') then
    raise exception 'غير مصرح بإدارة هذا العضو'; end if;
  select role into target_role from room_members where room_id=p_room and user_id=p_user;
  if target_role='moderator' and u is distinct from owner and not is_admin() then raise exception 'لا يمكن طرد مشرف الغرفة'; end if;
  if p_action='invite' then
    if exists(select 1 from room_blocks where room_id=p_room and user_id=p_user and until_at>now()) then raise exception 'العضو ممنوع من الغرفة'; end if;
    insert into room_members(room_id,user_id) values(p_room,p_user) on conflict do nothing;
    perform notify(p_user,'room_invite','أضيف اسمك إلى غرفة دردشة','يمكنك فتحها من المحادثات','/chat');
  elsif p_action in ('moderator','member') then
    if u is distinct from owner and not is_admin() then raise exception 'غير مصرح'; end if;
    insert into room_members(room_id,user_id,role) values(p_room,p_user,p_action)
      on conflict(room_id,user_id) do update set role=excluded.role;
  elsif p_action='kick' then
    if p_minutes not between 1 and 525600 then raise exception 'مدة غير صالحة'; end if;
    delete from room_members where room_id=p_room and user_id=p_user;
    insert into room_blocks values(p_room,p_user,now()+make_interval(mins=>p_minutes),'إزالة من الغرفة')
      on conflict(room_id,user_id) do update set until_at=excluded.until_at,reason=excluded.reason;
    perform notify(p_user,'room_kick','تمت إزالتك من غرفة','يمكنك العودة بعد انتهاء مدة المنع','/chat');
  elsif p_action='unblock' then
    delete from room_blocks where room_id=p_room and user_id=p_user;
  else raise exception 'إجراء غير صالح'; end if;
  insert into audit_log(actor,action,target,details) values(u,'room_'||p_action,p_user::text,jsonb_build_object('room',p_room));
end $$;
create or replace function public.room_members_list(p_room uuid) returns table(user_id uuid,username text,display_name text,avatar_url text,role text)
language plpgsql stable security definer set search_path=public as $$
begin
  if not room_access(p_room) then raise exception 'غير مصرح'; end if;
  return query select p.id,p.username,p.display_name,p.avatar_url,case when r.owner_id=p.id then 'owner' else m.role end
    from room_members m join profiles p on p.id=m.user_id join chat_rooms r on r.id=m.room_id
    where m.room_id=p_room and not p.banned order by p.username;
end $$;

create table if not exists public.chat_premium (
  user_id uuid primary key references public.profiles(id) on delete cascade, expires_at timestamptz not null
);
alter table public.chat_premium enable row level security;
revoke all on public.chat_premium from anon,authenticated;
create or replace function public.chat_premium_status(p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from chat_premium where user_id=p_user and expires_at>now())
$$;
create or replace function public.subscribe_chat_premium() returns timestamptz
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); expiry timestamptz;
begin
  perform 1 from profiles where id=u and not banned for update;
  if not found then raise exception 'غير مصرح'; end if;
  select expires_at into expiry from chat_premium where user_id=u;
  expiry:=greatest(coalesce(expiry,now()),now())+interval '30 days';
  perform ledger(u,-400,'chat_premium','اشتراك الدردشة 30 يوماً',null,null,null,u,false,false);
  insert into chat_premium values(u,expiry) on conflict(user_id) do update set expires_at=excluded.expires_at;
  return expiry;
end $$;
create or replace function public.my_chat_premium() returns timestamptz
language sql stable security definer set search_path=public as $$
  select expires_at from chat_premium where user_id=auth.uid()
$$;
create table if not exists public.chat_stickers (
  id uuid primary key default gen_random_uuid(), owner_id uuid references public.profiles(id) on delete cascade,
  label text not null check(char_length(label) between 1 and 40), emoji text, object_path text,
  premium boolean not null default false, active boolean not null default true,
  check((emoji is null) <> (object_path is null))
);
alter table public.chat_stickers enable row level security;
revoke all on public.chat_stickers from anon,authenticated;
grant select on public.chat_stickers to authenticated;
drop policy if exists sticker_read on public.chat_stickers;
create policy sticker_read on public.chat_stickers for select to authenticated using(active or public.is_admin() or owner_id=auth.uid());
insert into public.chat_stickers(id,label,emoji,premium) values
 ('00000000-0000-4000-8000-000000000001','ضحكة','😂',false),('00000000-0000-4000-8000-000000000002','حب','🥰',false),
 ('00000000-0000-4000-8000-000000000003','نار','🔥',false),('00000000-0000-4000-8000-000000000004','تحية','👋',false),
 ('00000000-0000-4000-8000-000000000005','تاج','👑',true),('00000000-0000-4000-8000-000000000006','ماسة','💎',true),
 ('00000000-0000-4000-8000-000000000007','نجوم','🌠',true),('00000000-0000-4000-8000-000000000008','تنين','🐉',true)
 on conflict(id) do nothing;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('stickers','stickers',true,1048576,array['image/png','image/webp']) on conflict(id) do nothing;
drop policy if exists sticker_upload on storage.objects;
create policy sticker_upload on storage.objects for insert to authenticated with check
  (bucket_id='stickers' and (storage.foldername(name))[1]=auth.uid()::text);
create or replace function public.create_chat_sticker(p_label text,p_path text) returns uuid
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); result uuid;
begin
  if not exists(select 1 from profiles where id=u and not banned) or split_part(p_path,'/',1)<>u::text
    or not exists(select 1 from storage.objects where bucket_id='stickers' and name=p_path)
    or char_length(trim(p_label)) not between 1 and 40 then raise exception 'ملصق غير صالح'; end if;
  if (select count(*) from chat_stickers where owner_id=u and active)>=30 then raise exception 'بلغت حد 30 ملصقاً'; end if;
  insert into chat_stickers(owner_id,label,object_path) values(u,trim(p_label),p_path) returning id into result;
  return result;
end $$;
create or replace function public.admin_hide_sticker(p_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform _require_admin(); update chat_stickers set active=false where id=p_id;
end $$;
alter table public.chat_messages add column if not exists sticker_id uuid references public.chat_stickers(id);
alter table public.chat_messages add column if not exists edited_at timestamptz;
alter table public.chat_reports add column if not exists reported_user uuid;
alter table public.chat_reports add column if not exists reported_username text;
alter table public.chat_reports add column if not exists reported_body text;
alter table public.chat_reports add column if not exists reported_url text;
alter function public.send_message(uuid,text,text,bigint) rename to send_message_v3;
revoke all on function public.send_message_v3(uuid,text,text,bigint) from public,anon,authenticated;
create or replace function public.send_message(p_room uuid,p_body text,p_image text default null,p_reply bigint default null) returns bigint
language plpgsql security definer set search_path=public as $$
begin
  if not room_access(p_room) then raise exception 'الغرفة غير متاحة لك'; end if;
  return send_message_v3(p_room,p_body,p_image,p_reply);
end $$;
create or replace function public.send_chat_sticker(p_room uuid,p_sticker uuid,p_reply bigint default null) returns bigint
language plpgsql security definer set search_path=public as $$
declare s chat_stickers%rowtype; mid bigint;
begin
  select * into s from chat_stickers where id=p_sticker and active;
  if not found or (s.premium and not chat_premium_status()) then raise exception 'الملصق غير متاح'; end if;
  mid:=send_message(p_room,'ملصق',null,p_reply);
  update chat_messages set sticker_id=p_sticker,body='' where id=mid;
  return mid;
end $$;
create or replace function public.edit_chat_message(p_id bigint,p_body text) returns void
language plpgsql security definer set search_path=public as $$
declare m chat_messages%rowtype;
begin
  select * into m from chat_messages where id=p_id for update;
  if not found or m.user_id is distinct from auth.uid() or not room_access(m.room_id) or m.deleted
    or m.sticker_id is not null or m.created_at<now()-interval '15 minutes'
    or exists(select 1 from chat_mutes where user_id=auth.uid() and until>now()) then raise exception 'لا يمكن تعديل الرسالة'; end if;
  if char_length(trim(p_body)) not between 1 and 500 then raise exception 'النص غير صالح'; end if;
  update chat_messages set body=trim(p_body),edited_at=now() where id=p_id;
end $$;
alter function public.delete_message(bigint) rename to delete_message_v3;
alter function public.react_message(bigint,text) rename to react_message_v3;
alter function public.report_message(bigint,text) rename to report_message_v3;
alter function public.pin_message(bigint) rename to pin_message_v3;
revoke all on function public.delete_message_v3(bigint),public.react_message_v3(bigint,text),
  public.report_message_v3(bigint,text),public.pin_message_v3(bigint) from public,anon,authenticated;
create or replace function public.delete_message(p_id bigint) returns void
language plpgsql security definer set search_path=public as $$
declare m chat_messages%rowtype;
begin
  select * into m from chat_messages where id=p_id;
  if not found or not room_access(m.room_id) then raise exception 'غير مصرح'; end if;
  if room_manage(m.room_id) then
    update chat_messages set deleted=true,body='',image_url=null,sticker_id=null where id=p_id;
  else perform delete_message_v3(p_id); end if;
end $$;
create or replace function public.react_message(p_id bigint,p_emoji text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from chat_messages m where m.id=p_id and room_access(m.room_id)) then raise exception 'غير مصرح'; end if;
  perform react_message_v3(p_id,p_emoji);
end $$;
create or replace function public.report_message(p_id bigint,p_reason text default null) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from chat_messages m where m.id=p_id and room_access(m.room_id)) then raise exception 'غير مصرح'; end if;
  perform report_message_v3(p_id,p_reason);
  update chat_reports r set reported_user=m.user_id,reported_username=p.username,reported_body=m.body,reported_url=m.image_url
    from chat_messages m join profiles p on p.id=m.user_id
    where r.message_id=p_id and r.reporter_id=auth.uid() and m.id=p_id and r.reported_user is null;
end $$;
create or replace function public.pin_message(p_id bigint) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from chat_messages m where m.id=p_id and room_access(m.room_id) and room_manage(m.room_id) and not m.deleted) then raise exception 'غير مصرح'; end if;
  update chat_messages set pinned_at=case when pinned_at is null then now() end where id=p_id;
end $$;
create table if not exists public.chat_notes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  body text not null check(char_length(body) between 1 and 80), expires_at timestamptz not null
);
alter table public.chat_notes enable row level security;
revoke all on public.chat_notes from anon,authenticated;
grant select on public.chat_notes to authenticated;
drop policy if exists notes_read on public.chat_notes;
create policy notes_read on public.chat_notes for select to authenticated using
  (expires_at>now() and exists(select 1 from public.profiles p where p.id=user_id and not p.banned));
create or replace function public.set_chat_note(p_body text) returns void
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid();
begin
  if not exists(select 1 from profiles where id=u and not banned) then raise exception 'غير مصرح'; end if;
  if coalesce(trim(p_body),'')='' then delete from chat_notes where user_id=u; return; end if;
  if char_length(trim(p_body))>80 then raise exception 'النوت لا تتجاوز 80 حرفاً'; end if;
  insert into chat_notes values(u,trim(p_body),now()+interval '24 hours')
    on conflict(user_id) do update set body=excluded.body,expires_at=excluded.expires_at;
end $$;
create table if not exists public.room_presence (
  room_id uuid references public.chat_rooms(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now(), typing_at timestamptz, primary key(room_id,user_id)
);
alter table public.room_presence enable row level security;
revoke all on public.room_presence from anon,authenticated;
create or replace function public.room_presence_ping(p_room uuid,p_active boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'غير مصرح'; end if;
  if not p_active then delete from room_presence where room_id=p_room and user_id=auth.uid(); return; end if;
  if not room_access(p_room) then raise exception 'الغرفة غير متاحة'; end if;
  insert into room_presence(room_id,user_id,seen_at) values(p_room,auth.uid(),now()) on conflict(room_id,user_id) do update set seen_at=excluded.seen_at;
end $$;
create or replace function public.room_typing(p_room uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not room_access(p_room) then raise exception 'غير مصرح'; end if;
  update room_presence set typing_at=now() where room_id=p_room and user_id=auth.uid()
    and (typing_at is null or typing_at<now()-interval '2 seconds');
end $$;
create or replace function public.room_typing_names(p_room uuid) returns text[]
language sql stable security definer set search_path=public as $$
  select coalesce(array_agg(coalesce(p.display_name,p.username)),array[]::text[])
  from room_presence s join profiles p on p.id=s.user_id
  where s.room_id=p_room and s.user_id<>auth.uid() and room_access(p_room) and room_access(p_room,p.id)
    and s.typing_at>now()-interval '6 seconds' and s.seen_at>now()-interval '90 seconds'
$$;
create or replace function public.room_online_list(p_room uuid) returns table(user_id uuid,username text,display_name text,avatar_url text,role text)
language plpgsql stable security definer set search_path=public as $$
begin
  if not room_access(p_room) then raise exception 'غير مصرح'; end if;
  return query select p.id,p.username,p.display_name,p.avatar_url,
    case when p.role='admin' then 'admin' when r.owner_id=p.id then 'owner' else coalesce(m.role,'member') end
    from room_presence s join profiles p on p.id=s.user_id join chat_rooms r on r.id=s.room_id
    left join room_members m on m.room_id=s.room_id and m.user_id=s.user_id
    where s.room_id=p_room and s.seen_at>now()-interval '90 seconds' and not p.banned and room_access(p_room,p.id)
    order by p.username;
end $$;
create or replace function public.room_registered_list(p_room uuid) returns table(user_id uuid,username text,display_name text,avatar_url text,role text)
language plpgsql stable security definer set search_path=public as $$
begin
  if not room_access(p_room) then raise exception 'غير مصرح'; end if;
  return query select p.id,p.username,p.display_name,p.avatar_url,case when r.owner_id=p.id then 'owner' else m.role end
    from room_members m join profiles p on p.id=m.user_id join chat_rooms r on r.id=m.room_id
    where m.room_id=p_room and not p.banned order by p.username;
end $$;
create table if not exists public.chat_saved_messages (
  user_id uuid references public.profiles(id) on delete cascade, message_id bigint references public.chat_messages(id) on delete cascade,
  primary key(user_id,message_id)
);
alter table public.chat_saved_messages enable row level security;
revoke all on public.chat_saved_messages from anon,authenticated;
create or replace function public.save_chat_message(p_id bigint) returns boolean
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from chat_messages m where m.id=p_id and not m.deleted and room_access(m.room_id)) then raise exception 'غير مصرح'; end if;
  delete from chat_saved_messages where user_id=auth.uid() and message_id=p_id;
  if found then return false; end if;
  insert into chat_saved_messages values(auth.uid(),p_id); return true;
end $$;
create or replace function public.saved_chat_messages(p_room uuid) returns setof public.chat_messages
language sql stable security definer set search_path=public as $$
  select m.* from chat_saved_messages s join chat_messages m on m.id=s.message_id
  where s.user_id=auth.uid() and m.room_id=p_room and room_access(p_room) and not m.deleted order by m.id desc limit 100
$$;
create or replace function public.chat_member_styles(p_room uuid,p_users uuid[])
returns table(id uuid,username text,display_name text,avatar_url text,equipped_title text,equipped_frame text,level integer,role text,premium boolean)
language sql stable security definer set search_path=public as $$
  select p.id,p.username,p.display_name,p.avatar_url,p.equipped_title,p.equipped_frame,p.level,
    case when p.role='admin' then 'admin' when r.owner_id=p.id then 'owner' else coalesce(m.role,'member') end,
    chat_premium_status(p.id)
  from profiles p join chat_rooms r on r.id=p_room left join room_members m on m.room_id=r.id and m.user_id=p.id
  where room_access(p_room) and p.id=any(p_users[1:200]) and not p.banned
$$;
-- Mentions in a private room reach only members with access.
create or replace function public.notify_mentions() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into notifications(user_id,kind,title,body,link)
  select p.id,'chat_mention','ذكرك أحدهم في الشات',left(new.body,60),'/chat'
  from profiles p where p.id<>new.user_id and room_access(new.room_id,p.id) and lower(p.username) in
    (select lower(rtrim(m[1],'.')) from regexp_matches(new.body,'@([^[:space:]@،,!?؟:]+)','g') m) limit 5;
  return new;
end $$;
-- Restrict every new security-definer entry point to signed-in users.
revoke all on function public.room_access(uuid,uuid),public.room_manage(uuid,uuid),
 public.create_community_room(text,text,text,boolean),public.room_member_action(uuid,uuid,text,integer),
 public.room_members_list(uuid),public.chat_premium_status(uuid),public.subscribe_chat_premium(),
 public.create_chat_sticker(text,text),public.admin_hide_sticker(uuid),public.send_message(uuid,text,text,bigint),
 public.send_chat_sticker(uuid,uuid,bigint),public.edit_chat_message(bigint,text),public.set_chat_note(text) from public,anon;
grant execute on function public.room_access(uuid,uuid),public.room_manage(uuid,uuid),
 public.create_community_room(text,text,text,boolean),public.room_member_action(uuid,uuid,text,integer),
 public.room_members_list(uuid),public.chat_premium_status(uuid),public.subscribe_chat_premium(),
 public.create_chat_sticker(text,text),public.admin_hide_sticker(uuid),public.send_message(uuid,text,text,bigint),
 public.send_chat_sticker(uuid,uuid,bigint),public.edit_chat_message(bigint,text),public.set_chat_note(text) to authenticated;
revoke all on function public.room_presence_ping(uuid,boolean),public.room_online_list(uuid),public.room_registered_list(uuid) from public,anon;
grant execute on function public.room_presence_ping(uuid,boolean),public.room_online_list(uuid),public.room_registered_list(uuid) to authenticated;
revoke all on function public.room_typing(uuid),public.room_typing_names(uuid) from public,anon;
grant execute on function public.room_typing(uuid),public.room_typing_names(uuid) to authenticated;
revoke all on function public.my_chat_premium() from public,anon;
grant execute on function public.my_chat_premium() to authenticated;
revoke all on function public.open_direct_chat(uuid),public.direct_chat_peer(uuid),public.chat_member_styles(uuid,uuid[]) from public,anon;
grant execute on function public.open_direct_chat(uuid),public.direct_chat_peer(uuid),public.chat_member_styles(uuid,uuid[]) to authenticated;
revoke all on function public.chat_pair_blocked(uuid,uuid),public.set_chat_block(uuid,boolean),public.my_chat_blocks() from public,anon;
grant execute on function public.set_chat_block(uuid,boolean),public.my_chat_blocks() to authenticated;
revoke all on function public.update_community_room(uuid,text,text,text,boolean),public.save_chat_message(bigint),public.saved_chat_messages(uuid) from public,anon;
grant execute on function public.update_community_room(uuid,text,text,text,boolean),public.save_chat_message(bigint),public.saved_chat_messages(uuid) to authenticated;
revoke all on function public.delete_message(bigint),public.react_message(bigint,text),public.report_message(bigint,text),public.pin_message(bigint) from public,anon;
grant execute on function public.delete_message(bigint),public.react_message(bigint,text),public.report_message(bigint,text),public.pin_message(bigint) to authenticated;
notify pgrst,'reload schema';
commit;
