-- ============================================================
-- 0003: المتابعة (Follow / Follow back) + زيارات الملفات + الشات العام
-- ============================================================

alter table public.profiles add column hide_visits boolean not null default false;  -- زيارة خفية
grant update (hide_visits) on public.profiles to authenticated;

-- ---------- المتابعة ----------
create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followed_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index follows_followed_idx on public.follows (followed_id, created_at desc);

-- ---------- الزيارات (زيارة واحدة مسجَّلة لكل زائر في اليوم، مع عدّاد) ----------
create table public.profile_visits (
  visitor_id uuid not null references public.profiles(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  visits integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (visitor_id, profile_id, day),
  check (visitor_id <> profile_id)
);
create index visits_profile_idx on public.profile_visits (profile_id, last_at desc);

-- ---------- الشات ----------
create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  description text,
  icon text not null default '💬',
  slow_mode_seconds integer not null default 3 check (slow_mode_seconds between 0 and 600),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
insert into public.chat_rooms(name, description, icon, sort) values ('الشات العام', 'تحدّث مع كل أعضاء مجتمع زين', '🌐', 0);

create table public.chat_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 500),
  image_url text,
  reply_to bigint references public.chat_messages(id) on delete set null,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index chat_msg_room_idx on public.chat_messages (room_id, id desc);
create index chat_msg_user_idx on public.chat_messages (user_id, created_at desc);

create table public.chat_mutes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  until timestamptz not null,
  reason text,
  muted_by uuid
);
create table public.chat_reports (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text,
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);

-- ============================================================
-- المتابعة
-- ============================================================
create or replace function public.toggle_follow(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me public.profiles%rowtype; v_back boolean; v_now boolean; v_recent int;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_user = uid then raise exception 'لا يمكنك متابعة نفسك'; end if;
  select * into me from public.profiles where id = uid and not banned;
  if not found then raise exception 'هذا الحساب محظور'; end if;
  if not exists (select 1 from public.profiles where id = p_user and not banned) then raise exception 'المستخدم غير موجود'; end if;

  if exists (select 1 from public.follows where follower_id = uid and followed_id = p_user) then
    delete from public.follows where follower_id = uid and followed_id = p_user;
    v_now := false;
  else
    select count(*) into v_recent from public.follows where follower_id = uid and created_at > now() - interval '1 hour';
    if v_recent >= 60 then raise exception 'تابعت عدداً كبيراً من المستخدمين، حاول لاحقاً'; end if;
    insert into public.follows(follower_id, followed_id) values (uid, p_user);
    v_now := true;
    v_back := exists (select 1 from public.follows where follower_id = p_user and followed_id = uid);
    if not exists (select 1 from public.notifications where user_id = p_user and kind = 'follow'
                   and body = me.username and created_at > now() - interval '1 day') then
      perform public.notify(p_user, 'follow',
        case when v_back then 'تابعك بالمقابل' else 'متابع جديد' end, me.username, '/u/' || me.username);
    end if;
  end if;
  return jsonb_build_object('following', v_now,
    'followers', (select count(*) from public.follows where followed_id = p_user),
    'follows_me', exists (select 1 from public.follows where follower_id = p_user and followed_id = uid));
end $$;

create or replace function public.get_follow_list(p_username text, p_kind text, p_limit integer default 100)
returns table (user_id uuid, username text, display_name text, avatar_url text, level integer,
               equipped_title text, equipped_frame text, i_follow boolean, follows_me boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_target uuid; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_kind not in ('followers','following') then raise exception 'نوع غير صالح'; end if;
  select pr.id into v_target from public.profiles pr where lower(pr.username) = lower(p_username) and not pr.banned;
  if v_target is null then return; end if;
  return query
  select p.id, p.username, p.display_name, p.avatar_url, p.level, p.equipped_title, p.equipped_frame,
         exists (select 1 from public.follows x where x.follower_id = uid and x.followed_id = p.id),
         exists (select 1 from public.follows x where x.follower_id = p.id and x.followed_id = uid)
  from public.follows f
  join public.profiles p on p.id = case when p_kind = 'followers' then f.follower_id else f.followed_id end
  where (case when p_kind = 'followers' then f.followed_id else f.follower_id end) = v_target and not p.banned
  order by f.created_at desc limit least(p_limit, 300);
end $$;

-- ============================================================
-- الزيارات
-- ============================================================
create or replace function public.record_profile_visit(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_target uuid; v_hide boolean;
begin
  if uid is null then return; end if;
  select hide_visits into v_hide from public.profiles where id = uid and not banned;
  if v_hide is null or v_hide then return; end if;          -- زائر مخفي أو محظور: لا نسجّل
  select id into v_target from public.profiles where lower(username) = lower(p_username) and not banned;
  if v_target is null or v_target = uid then return; end if;
  insert into public.profile_visits(visitor_id, profile_id, day) values (uid, v_target, public.app_today())
  on conflict (visitor_id, profile_id, day) do update set visits = public.profile_visits.visits + 1, last_at = now();
end $$;

-- زوّار ملفي فقط (لا يستطيع أحد رؤية زوار غيره)
create or replace function public.get_my_visitors(p_limit integer default 50)
returns table (user_id uuid, username text, display_name text, avatar_url text, level integer,
               equipped_frame text, visits bigint, last_at timestamptz, i_follow boolean)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  return query
  select p.id, p.username, p.display_name, p.avatar_url, p.level, p.equipped_frame,
         sum(v.visits)::bigint, max(v.last_at),
         exists (select 1 from public.follows f where f.follower_id = uid and f.followed_id = p.id)
  from public.profile_visits v join public.profiles p on p.id = v.visitor_id
  where v.profile_id = uid and not p.banned and v.last_at > now() - interval '30 days'
  group by p.id order by max(v.last_at) desc limit least(p_limit, 200);
end $$;

-- الملف العام: يضاف إليه المتابعون والمتابَعون والزيارات
create or replace function public.get_public_profile(p_username text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.profiles%rowtype; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into p from public.profiles where lower(username) = lower(p_username) and not banned;
  if not found then return null; end if;
  return jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
    'level', p.level, 'level_name', public.level_name(p.level), 'xp_lifetime', p.xp_lifetime,
    'created_at', p.created_at, 'equipped_title', p.equipped_title, 'equipped_frame', p.equipped_frame,
    'instagram_username', case when p.ig_verified then p.instagram_username end,
    'tasks_done', (select count(*) from public.task_submissions s where s.user_id = p.id and s.status = 'completed'),
    'followers', (select count(*) from public.follows where followed_id = p.id),
    'following', (select count(*) from public.follows where follower_id = p.id),
    'is_me', p.id = uid,
    'is_following', exists (select 1 from public.follows where follower_id = uid and followed_id = p.id),
    'follows_me', exists (select 1 from public.follows where follower_id = p.id and followed_id = uid),
    'visits_total', (select coalesce(sum(visits), 0) from public.profile_visits where profile_id = p.id),
    'achievements', coalesce((select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'icon', a.icon, 'description', a.description, 'earned_at', ua.earned_at)
                 order by ua.earned_at) from public.user_achievements ua join public.achievements a on a.code = ua.code where ua.user_id = p.id), '[]'::jsonb));
end $$;

-- ============================================================
-- الشات
-- ============================================================
create or replace function public.send_message(p_room uuid, p_body text, p_image text default null, p_reply bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); r public.chat_rooms%rowtype; v_body text := trim(coalesce(p_body, ''));
  v_last timestamptz; v_cnt int; v_id bigint; v_reply public.chat_messages%rowtype; me text;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select username into me from public.profiles where id = uid and not banned;
  if me is null then raise exception 'هذا الحساب محظور'; end if;
  select * into r from public.chat_rooms where id = p_room and active;
  if not found then raise exception 'الغرفة غير متاحة'; end if;
  if exists (select 1 from public.chat_mutes where user_id = uid and until > now()) then
    raise exception 'أنت مكتوم مؤقتاً من الشات';
  end if;
  v_body := regexp_replace(v_body, '[\x00-\x08\x0B\x0C\x0E-\x1F]', '', 'g');
  if char_length(v_body) > 500 then raise exception 'الرسالة طويلة (الحد 500 حرف)'; end if;
  if v_body = '' and p_image is null then raise exception 'اكتب رسالة أو أرفق صورة'; end if;
  if p_image is not null and (p_image !~ '^https://' or p_image !~ '/storage/v1/object/public/chat/') then
    raise exception 'رابط الصورة غير مسموح';
  end if;

  select max(created_at) into v_last from public.chat_messages where user_id = uid and room_id = p_room;
  if r.slow_mode_seconds > 0 and v_last is not null and v_last > now() - make_interval(secs => r.slow_mode_seconds) then
    raise exception 'مهلاً، انتظر % ثوانٍ بين الرسائل', r.slow_mode_seconds;
  end if;
  select count(*) into v_cnt from public.chat_messages where user_id = uid and created_at > now() - interval '1 minute';
  if v_cnt >= 15 then raise exception 'ترسل رسائل كثيرة جداً، انتظر قليلاً'; end if;

  if p_reply is not null then
    select * into v_reply from public.chat_messages where id = p_reply and room_id = p_room;
    if not found then p_reply := null; end if;
  end if;
  insert into public.chat_messages(room_id, user_id, body, image_url, reply_to) values (p_room, uid, v_body, p_image, p_reply) returning id into v_id;
  if v_reply.id is not null and v_reply.user_id <> uid and not v_reply.deleted then
    perform public.notify(v_reply.user_id, 'chat_reply', 'ردّ على رسالتك في الشات', me || ': ' || left(v_body, 60), '/chat');
  end if;
  return v_id;
end $$;

create or replace function public.delete_message(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m public.chat_messages%rowtype; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into m from public.chat_messages where id = p_id;
  if not found then raise exception 'الرسالة غير موجودة'; end if;
  if m.user_id <> uid and not public.is_admin() then raise exception 'غير مصرح'; end if;
  update public.chat_messages set deleted = true, body = '', image_url = null where id = p_id;
  update public.chat_reports set resolved = true where message_id = p_id;
  if m.user_id <> uid then
    insert into public.audit_log(actor, action, target) values (uid, 'chat_delete', p_id::text);
  end if;
end $$;

create or replace function public.report_message(p_id bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.chat_messages where id = p_id and user_id <> uid and not deleted) then
    raise exception 'لا يمكن الإبلاغ عن هذه الرسالة';
  end if;
  insert into public.chat_reports(message_id, reporter_id, reason) values (p_id, uid, left(p_reason, 200)) on conflict do nothing;
end $$;

create or replace function public.admin_mute_chat(p_user uuid, p_minutes integer, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() then raise exception 'لا يمكنك كتم نفسك'; end if;
  if p_minutes is null or p_minutes <= 0 then
    delete from public.chat_mutes where user_id = p_user;
  else
    insert into public.chat_mutes(user_id, until, reason, muted_by) values (p_user, now() + make_interval(mins => p_minutes), p_reason, auth.uid())
    on conflict (user_id) do update set until = excluded.until, reason = excluded.reason, muted_by = excluded.muted_by;
    perform public.notify(p_user, 'chat_mute', 'تم كتمك من الشات', coalesce(p_reason, 'مخالفة قواعد الشات'), '/chat');
  end if;
  insert into public.audit_log(actor, action, target, details)
  values (auth.uid(), case when p_minutes > 0 then 'chat_mute' else 'chat_unmute' end, p_user::text, jsonb_build_object('minutes', p_minutes, 'reason', p_reason));
end $$;

-- ============================================================
-- الأمان
-- ============================================================
alter table public.follows enable row level security;
alter table public.profile_visits enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_mutes enable row level security;
alter table public.chat_reports enable row level security;

create policy follows_read on public.follows for select to authenticated
  using (follower_id = auth.uid() or followed_id = auth.uid() or public.is_admin());
create policy rooms_read on public.chat_rooms for select to authenticated using (active or public.is_admin());
create policy rooms_admin on public.chat_rooms for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy msgs_read on public.chat_messages for select to authenticated using (true);
create policy mutes_read on public.chat_mutes for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy reports_admin on public.chat_reports for select to authenticated using (public.is_admin());
create policy reports_admin_upd on public.chat_reports for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- لا تعتمد على الصلاحيات الافتراضية في Supabase: نسحب كل شيء ثم نمنح ما نحتاجه
revoke all on public.follows, public.profile_visits, public.chat_rooms, public.chat_messages, public.chat_mutes, public.chat_reports from anon, authenticated;
grant select on public.follows, public.chat_rooms, public.chat_messages, public.chat_mutes, public.chat_reports to authenticated;
grant insert, update, delete on public.chat_rooms to authenticated;           -- محكومة بسياسة المدير
grant update (resolved) on public.chat_reports to authenticated;

revoke execute on function public.toggle_follow(uuid), public.get_follow_list(text, text, integer), public.record_profile_visit(text),
  public.get_my_visitors(integer), public.send_message(uuid, text, text, bigint), public.delete_message(bigint),
  public.report_message(bigint, text), public.admin_mute_chat(uuid, integer, text), public.get_public_profile(text)
  from public, anon, authenticated;
grant execute on function public.toggle_follow(uuid), public.get_follow_list(text, text, integer), public.record_profile_visit(text),
  public.get_my_visitors(integer), public.send_message(uuid, text, text, bigint), public.delete_message(bigint),
  public.report_message(bigint, text), public.admin_mute_chat(uuid, integer, text), public.get_public_profile(text)
  to authenticated;

-- يجبر واجهة Supabase API على التعرف على الدوال الجديدة فوراً
notify pgrst, 'reload schema';
