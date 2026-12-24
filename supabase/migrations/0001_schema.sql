-- ============================================================
-- ZAIN7 HUB — المخطط الكامل (PostgreSQL / Supabase)
-- كل عمليات النقاط تمر عبر دوال SECURITY DEFINER ذرية.
-- ============================================================

-- ---------- الإعدادات (قابلة للتعديل من لوحة الإدارة) ----------
create table public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.settings(key, value) values
 ('timezone', '"Africa/Algiers"'),
 ('xp', '{"daily_login":5,"daily_challenge":10,"task_comment":10,"task_like":5,"task_repost":10,"task_share":15,"contest_win":50,"special_challenge":20}'),
 ('daily_caps', '{"daily_login":5,"daily_challenge":30,"task_comment":100,"task_like":50,"task_repost":50,"task_share":75,"special_challenge":60}'),
 ('levels', '[{"level":1,"name":"مبتدئ","min":0},{"level":2,"name":"هاوٍ","min":100},{"level":3,"name":"محترف","min":300},{"level":4,"name":"أسطورة","min":700},{"level":5,"name":"النخبة","min":1500}]'),
 ('wheel', '{"cost":10,"free_per_day":1,"max_per_day":5,"prizes":[{"label":"+5 نقاط","xp":5,"weight":35},{"label":"+10 نقاط","xp":10,"weight":25},{"label":"+20 نقطة","xp":20,"weight":15},{"label":"+50 نقطة","xp":50,"weight":5},{"label":"لا شيء","xp":0,"weight":20}]}'),
 ('instagram', '{"account":"zain7_va","link_media_id":""}');

-- ---------- المستخدمون ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('user','admin')),
  banned boolean not null default false,
  ban_reason text,
  xp_balance integer not null default 0 check (xp_balance >= 0),
  xp_lifetime integer not null default 0 check (xp_lifetime >= 0),
  level integer not null default 1,
  login_streak integer not null default 0,
  last_login_date date,
  instagram_username text,
  ig_verified boolean not null default false,
  equipped_title text,
  equipped_frame text,
  created_at timestamptz not null default now()
);
create unique index profiles_username_uq on public.profiles (lower(username));
create unique index profiles_ig_verified_uq on public.profiles (lower(instagram_username)) where ig_verified;

-- بيانات خاصة لا تظهر لبقية المستخدمين
create table public.profile_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  ig_link_code text,
  ig_user_id text
);

-- ---------- سجل النقاط ----------
create table public.xp_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null check (amount <> 0),
  kind text not null,
  reason text,
  ref_type text,
  ref_id text,
  idempotency_key text unique,
  created_by uuid,
  balance_after integer not null,
  created_at timestamptz not null default now()
);
create index xp_tx_user_idx on public.xp_transactions (user_id, created_at desc);
create index xp_tx_kind_idx on public.xp_transactions (kind, created_at);

-- ---------- منشورات ومهام Instagram ----------
create table public.ig_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  permalink text not null,
  cover_url text,
  ig_media_id text,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.ig_posts(id) on delete cascade,
  type text not null check (type in ('comment','like','repost','share')),
  title text not null,
  description text,
  xp integer not null check (xp >= 0),
  status text not null default 'active' check (status in ('active','paused','ended')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.task_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'in_progress'
    check (status in ('in_progress','pending','verified','rejected','completed')),
  method text check (method in ('auto','manual','self_declared')),
  proof_url text,
  proof_note text,
  ig_comment_id text unique,
  reject_reason text,
  reviewed_by uuid,
  xp_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  completed_at timestamptz,
  unique (task_id, user_id)
);
create index task_sub_status_idx on public.task_submissions (status, submitted_at);

-- تعليقات واردة من Webhook / Graph API (تكتبها الخدمة فقط)
create table public.ig_comments (
  comment_id text primary key,
  media_id text not null,
  ig_user_id text,
  username text,
  body text,
  commented_at timestamptz not null default now()
);
create index ig_comments_media_idx on public.ig_comments (media_id, lower(username));

-- ---------- المتجر ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  image_url text,
  price integer not null check (price >= 0),
  stock integer check (stock is null or stock >= 0),   -- null = غير محدود
  terms text,
  kind text not null default 'item' check (kind in ('title','frame','item')),
  grant_value text,           -- نص اللقب أو معرّف الإطار عند kind=title/frame
  per_user_limit integer,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  kind text not null,
  grant_value text,
  price integer not null,
  status text not null default 'pending' check (status in ('pending','fulfilled','cancelled')),
  admin_note text,
  created_at timestamptz not null default now()
);
create index purchases_user_idx on public.purchases (user_id, created_at desc);

-- ---------- عجلة الحظ ----------
create table public.wheel_spins (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  cost integer not null default 0,
  prize_label text not null,
  prize_xp integer not null default 0,
  created_at timestamptz not null default now()
);
create index wheel_user_idx on public.wheel_spins (user_id, created_at desc);

-- ---------- التحديات والمسابقات ----------
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'daily' check (category in ('daily','special')),
  kind text not null default 'trivia' check (kind in ('trivia','voice','anime_name','quote','dubbing','quick')),
  question text not null,
  media_url text,
  options text[] not null check (array_length(options,1) >= 2),
  explanation text,
  xp integer not null default 10 check (xp >= 0),
  active_date date,                 -- للتحدي اليومي
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- الإجابات الصحيحة في جدول منفصل لا يقرؤه إلا المدير
create table public.challenge_answers (
  challenge_id uuid primary key references public.challenges(id) on delete cascade,
  correct_index integer not null check (correct_index >= 0)
);
create table public.challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  chosen integer not null,
  correct boolean not null,
  xp_awarded integer not null default 0,
  created_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);

-- ---------- الإنجازات ----------
create table public.achievements (
  code text primary key,
  name text not null,
  description text not null,
  icon text not null default '🏅',
  metric text not null check (metric in ('login_streak','level','top3','lifetime_xp','tasks_completed','dubbing_win','manual')),
  threshold integer not null default 0,
  title text,                       -- لقب يُمنح مع الوسام
  active boolean not null default true
);
create table public.user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  code text not null references public.achievements(code) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, code)
);

insert into public.achievements(code,name,description,icon,metric,threshold,title) values
 ('loyal','المخلص','تسجيل الدخول 7 أيام متتالية','🔥','login_streak',7,'المخلص'),
 ('voice','صاحب الحنجرة','الفوز بتحدي دوبلاج','🎙️','dubbing_win',1,'صاحب الحنجرة'),
 ('legend','الأسطورة','الوصول إلى المستوى الخامس','👑','level',5,'الأسطورة'),
 ('competitor','المنافس','دخول أفضل 3 في الترتيب العام','🥇','top3',3,'المنافس'),
 ('collector','جامع النقاط','جمع 1000 نقطة','💎','lifetime_xp',1000,'جامع النقاط'),
 ('engaged','المتفاعل','إكمال 20 مهمة','⚡','tasks_completed',20,'المتفاعل');

-- ---------- الإشعارات وسجل الإدارة ----------
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notif_user_idx on public.notifications (user_id, read, created_at desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  target text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================
-- دوال مساعدة
-- ============================================================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and not banned from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.app_tz() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(trim(both '"' from (select value::text from public.settings where key='timezone')), 'UTC')
$$;

create or replace function public.app_today() returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone public.app_tz())::date
$$;

create or replace function public.day_start(d date) returns timestamptz
language sql stable security definer set search_path = public as $$
  select d::timestamp at time zone public.app_tz()
$$;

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

create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text default null, p_link text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications(user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link)
$$;

-- ============================================================
-- النواة: دفتر النقاط (ledger) — الدالة الوحيدة التي تغيّر الرصيد
-- ============================================================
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

-- ============================================================
-- الإنجازات
-- ============================================================
create or replace function public.grant_achievement(p_user uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.achievements%rowtype; v_ins boolean;
begin
  select * into a from public.achievements where code = p_code and active;
  if not found then return; end if;
  insert into public.user_achievements(user_id, code) values (p_user, p_code) on conflict do nothing;
  get diagnostics v_ins = row_count;
  if v_ins then
    perform public.notify(p_user, 'achievement', 'وسام جديد: ' || a.name,
      coalesce('حصلت على لقب «' || a.title || '»', a.description), '/profile');
  end if;
end $$;

create or replace function public.check_achievements(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles%rowtype; a record; v_rank int; v_done int; v_ok boolean;
begin
  select * into p from public.profiles where id = p_user;
  select count(*) into v_done from public.task_submissions where user_id = p_user and status = 'completed';
  select count(*) + 1 into v_rank from public.profiles x
   where not x.banned and (x.xp_lifetime > p.xp_lifetime or (x.xp_lifetime = p.xp_lifetime and x.created_at < p.created_at));
  for a in select * from public.achievements where active loop
    v_ok := case a.metric
      when 'login_streak' then p.login_streak >= a.threshold
      when 'level' then p.level >= a.threshold
      when 'top3' then p.xp_lifetime > 0 and v_rank <= a.threshold
      when 'lifetime_xp' then p.xp_lifetime >= a.threshold
      when 'tasks_completed' then v_done >= a.threshold
      else false end;
    if v_ok then perform public.grant_achievement(p_user, a.code); end if;
  end loop;
  if p.xp_lifetime > 0 and v_rank <= 3 and not exists (
       select 1 from public.notifications where user_id = p_user and kind = 'top3'
         and created_at > now() - interval '7 days') then
    perform public.notify(p_user, 'top3', 'أنت ضمن أفضل 3!', 'مركزك الحالي: ' || v_rank, '/leaderboard');
  end if;
end $$;

-- ============================================================
-- الدخول اليومي
-- ============================================================
create or replace function public.claim_daily_login() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles%rowtype; today date := public.app_today(); v_streak int; v_xp int; v_got int;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into p from public.profiles where id = uid for update;
  if p.banned then raise exception 'هذا الحساب محظور'; end if;
  if p.last_login_date = today then return jsonb_build_object('claimed', false, 'streak', p.login_streak); end if;
  v_streak := case when p.last_login_date = today - 1 then p.login_streak + 1 else 1 end;
  update public.profiles set last_login_date = today, login_streak = v_streak where id = uid;
  select (value->>'daily_login')::int into v_xp from public.settings where key = 'xp';
  v_got := public.ledger(uid, coalesce(v_xp,0), 'daily_login', 'تسجيل الدخول اليومي', 'login', today::text,
                         'login:' || uid || ':' || today);
  perform public.check_achievements(uid);
  return jsonb_build_object('claimed', true, 'xp', v_got, 'streak', v_streak);
end $$;

-- ============================================================
-- ربط حساب Instagram (إثبات الملكية بتعليق يحمل رمزاً، بدون كلمة مرور)
-- ============================================================
create or replace function public.request_ig_link(p_username text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_user text := lower(regexp_replace(trim(p_username), '^@', '')); v_code text;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  if v_user !~ '^[a-z0-9._]{1,30}$' then raise exception 'اسم مستخدم Instagram غير صالح'; end if;
  if exists (select 1 from public.profiles where lower(instagram_username) = v_user and ig_verified and id <> uid) then
    raise exception 'هذا الحساب مرتبط بمستخدم آخر';
  end if;
  v_code := 'Z7-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  update public.profiles set instagram_username = v_user, ig_verified = false where id = uid;
  insert into public.profile_private(user_id, ig_link_code) values (uid, v_code)
    on conflict (user_id) do update set ig_link_code = excluded.ig_link_code, ig_user_id = null;
  return v_code;
end $$;

create or replace function public.verify_ig_link() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles%rowtype; v_code text; c public.ig_comments%rowtype;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into p from public.profiles where id = uid;
  select ig_link_code into v_code from public.profile_private where user_id = uid;
  if p.instagram_username is null or v_code is null then raise exception 'ابدأ بإدخال اسم حسابك أولاً'; end if;
  select * into c from public.ig_comments
   where lower(username) = lower(p.instagram_username) and body ilike '%' || v_code || '%'
   order by commented_at desc limit 1;
  if not found then return jsonb_build_object('verified', false); end if;
  if exists (select 1 from public.profiles where lower(instagram_username) = lower(p.instagram_username) and ig_verified and id <> uid) then
    raise exception 'هذا الحساب مرتبط بمستخدم آخر';
  end if;
  update public.profiles set ig_verified = true where id = uid;
  update public.profile_private set ig_user_id = c.ig_user_id, ig_link_code = null where user_id = uid;
  perform public.notify(uid, 'ig', 'تم ربط حساب Instagram', '@' || p.instagram_username, '/profile');
  return jsonb_build_object('verified', true);
end $$;

-- يُستدعى من مسار OAuth الرسمي (service_role فقط)
create or replace function public.link_ig_oauth(p_user uuid, p_username text, p_ig_user_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where lower(instagram_username) = lower(p_username) and ig_verified and id <> p_user) then
    raise exception 'هذا الحساب مرتبط بمستخدم آخر';
  end if;
  update public.profiles set instagram_username = lower(p_username), ig_verified = true where id = p_user;
  insert into public.profile_private(user_id, ig_user_id) values (p_user, p_ig_user_id)
    on conflict (user_id) do update set ig_user_id = excluded.ig_user_id, ig_link_code = null;
end $$;

-- ============================================================
-- مهام Instagram
-- ============================================================
create or replace function public.task_xp_kind(p_type text) returns text
language sql immutable as $$ select 'task_' || p_type $$;

create or replace function public._task_guard(p_task uuid) returns public.tasks
language plpgsql security definer set search_path = public as $$
declare t public.tasks%rowtype; b boolean;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  select banned into b from public.profiles where id = auth.uid();
  if b then raise exception 'هذا الحساب محظور'; end if;
  select * into t from public.tasks where id = p_task;
  if not found then raise exception 'المهمة غير موجودة'; end if;
  if t.status <> 'active' or t.starts_at > now() or (t.ends_at is not null and t.ends_at < now()) then
    raise exception 'هذه المهمة غير متاحة حالياً';
  end if;
  return t;
end $$;

create or replace function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks;
begin
  t := public._task_guard(p_task);
  insert into public.task_submissions(task_id, user_id, status) values (p_task, auth.uid(), 'in_progress')
  on conflict (task_id, user_id) do nothing;
end $$;

-- التحقق المباشر من تعليق (يعتمد على ig_comments التي يملؤها Webhook / Graph API)
create or replace function public.verify_comment_task(p_task uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); t public.tasks; post public.ig_posts%rowtype; p public.profiles%rowtype;
  s public.task_submissions%rowtype; c public.ig_comments%rowtype; priv public.profile_private%rowtype; v_got int;
begin
  t := public._task_guard(p_task);
  if t.type <> 'comment' then raise exception 'هذه ليست مهمة تعليق'; end if;
  select * into post from public.ig_posts where id = t.post_id;
  select * into p from public.profiles where id = uid;
  select * into priv from public.profile_private where user_id = uid;
  insert into public.task_submissions(task_id, user_id, status) values (p_task, uid, 'in_progress')
    on conflict (task_id, user_id) do nothing;
  select * into s from public.task_submissions where task_id = p_task and user_id = uid for update;
  if s.status = 'completed' then return jsonb_build_object('status','completed','xp',0,'already',true); end if;
  if s.status = 'pending' then return jsonb_build_object('status','pending'); end if;

  if not p.ig_verified then
    return jsonb_build_object('status','need_link','message','اربط حساب Instagram وأكّد ملكيته أولاً، أو أرسل إثباتاً للمراجعة');
  end if;
  if post.ig_media_id is null or post.ig_media_id = '' then
    return jsonb_build_object('status','not_available','message','التحقق المباشر غير متاح لهذا المنشور، أرسل إثباتاً للمراجعة');
  end if;

  select * into c from public.ig_comments cm
   where cm.media_id = post.ig_media_id
     and (cm.ig_user_id = priv.ig_user_id and priv.ig_user_id is not null or lower(cm.username) = lower(p.instagram_username))
     and cm.commented_at >= t.created_at
     and length(trim(coalesce(cm.body,''))) > 0
     and not exists (select 1 from public.task_submissions x where x.ig_comment_id = cm.comment_id)
   order by cm.commented_at desc limit 1;
  if not found then
    return jsonb_build_object('status','not_found','message','لم نجد تعليقاً من حسابك على هذا المنشور بعد');
  end if;

  v_got := public.ledger(uid, t.xp, 'task_comment', 'مهمة تعليق: ' || t.title, 'task', t.id::text, 'task:' || t.id || ':' || uid);
  update public.task_submissions set status = 'completed', method = 'auto', ig_comment_id = c.comment_id,
         xp_awarded = v_got, submitted_at = now(), completed_at = now() where id = s.id;
  perform public.check_achievements(uid);
  return jsonb_build_object('status','completed','xp',v_got);
end $$;

-- إرسال إثبات للمراجعة (التعليق عند تعذر التحقق، والإعجاب/إعادة النشر/المشاركة دائماً)
create or replace function public.submit_task_proof(p_task uuid, p_proof_url text, p_note text, p_self_declared boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t public.tasks; s public.task_submissions%rowtype;
begin
  t := public._task_guard(p_task);
  if not p_self_declared and coalesce(trim(p_proof_url),'') = '' and coalesce(trim(p_note),'') = '' then
    raise exception 'أرفق رابطاً أو لقطة شاشة كإثبات';
  end if;
  insert into public.task_submissions(task_id, user_id, status) values (p_task, uid, 'in_progress')
    on conflict (task_id, user_id) do nothing;
  select * into s from public.task_submissions where task_id = p_task and user_id = uid for update;
  if s.status in ('completed','pending') then raise exception 'تم إرسال هذه المهمة مسبقاً'; end if;
  update public.task_submissions set status = 'pending', proof_url = nullif(trim(p_proof_url),''),
         proof_note = nullif(trim(p_note),''), reject_reason = null,
         method = case when p_self_declared and coalesce(trim(p_proof_url),'')='' then 'self_declared' else 'manual' end,
         submitted_at = now()
   where id = s.id;
end $$;

-- ============================================================
-- المتجر
-- ============================================================
create or replace function public.buy_product(p_product uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); pr public.products%rowtype; v_bal int; v_cnt int; v_purchase uuid;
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
  if v_bal < pr.price then raise exception 'رصيد النقاط غير كافٍ'; end if;

  insert into public.purchases(user_id, product_id, product_name, kind, grant_value, price)
  values (uid, pr.id, pr.name, pr.kind, pr.grant_value, pr.price) returning id into v_purchase;
  perform public.ledger(uid, -pr.price, 'purchase', 'شراء: ' || pr.name, 'purchase', v_purchase::text,
                        'purchase:' || v_purchase, null, false, false);
  if pr.stock is not null then update public.products set stock = stock - 1 where id = pr.id; end if;
  perform public.notify(uid, 'purchase', 'تمت عملية الشراء', pr.name, '/profile');
  return jsonb_build_object('purchase_id', v_purchase, 'price', pr.price);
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

-- ============================================================
-- عجلة الحظ (الاختيار على الخادم)
-- ============================================================
create or replace function public.spin_wheel() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); w jsonb; v_today int; v_cost int := 0; v_total numeric; v_r numeric; v_acc numeric := 0;
  prize jsonb; v_prize jsonb; v_free int; v_max int; v_bal int;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  select xp_balance into v_bal from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'هذا الحساب محظور'; end if;
  select value into w from public.settings where key = 'wheel';
  v_free := coalesce((w->>'free_per_day')::int, 0);
  v_max := coalesce((w->>'max_per_day')::int, 1);
  select count(*) into v_today from public.wheel_spins where user_id = uid and created_at >= public.day_start(public.app_today());
  if v_today >= v_max then raise exception 'استنفدت محاولاتك اليومية'; end if;
  if v_today >= v_free then
    v_cost := coalesce((w->>'cost')::int, 0);
    if v_bal < v_cost then raise exception 'رصيد النقاط غير كافٍ لشراء محاولة'; end if;
  end if;

  select sum((x->>'weight')::numeric) into v_total from jsonb_array_elements(w->'prizes') x;
  if v_total is null or v_total <= 0 then raise exception 'إعدادات العجلة غير صحيحة'; end if;
  v_r := random() * v_total;
  for prize in select * from jsonb_array_elements(w->'prizes') loop
    v_acc := v_acc + (prize->>'weight')::numeric;
    if v_r < v_acc then v_prize := prize; exit; end if;
  end loop;
  if v_prize is null then v_prize := (w->'prizes') -> (jsonb_array_length(w->'prizes') - 1); end if;

  insert into public.wheel_spins(user_id, cost, prize_label, prize_xp)
  values (uid, v_cost, v_prize->>'label', (v_prize->>'xp')::int);
  if v_cost > 0 then
    perform public.ledger(uid, -v_cost, 'wheel_cost', 'محاولة عجلة الحظ', 'wheel', null, null, null, false, false);
  end if;
  if (v_prize->>'xp')::int > 0 then
    perform public.ledger(uid, (v_prize->>'xp')::int, 'wheel', 'جائزة عجلة الحظ', 'wheel', null, null, null, true, true);
  end if;
  return jsonb_build_object('label', v_prize->>'label', 'xp', (v_prize->>'xp')::int, 'cost', v_cost,
                            'spins_left', v_max - v_today - 1);
end $$;

-- ============================================================
-- التحديات
-- ============================================================
create or replace function public.get_daily_challenge() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.challenges%rowtype; a public.challenge_attempts%rowtype; v_correct int;
begin
  select * into c from public.challenges
   where category = 'daily' and active and active_date = public.app_today() order by created_at desc limit 1;
  if not found then return null; end if;
  select * into a from public.challenge_attempts where challenge_id = c.id and user_id = uid;
  if found then select correct_index into v_correct from public.challenge_answers where challenge_id = c.id; end if;
  return jsonb_build_object('id', c.id, 'kind', c.kind, 'question', c.question, 'media_url', c.media_url,
    'options', to_jsonb(c.options), 'xp', c.xp,
    'attempt', case when a.id is null then null else jsonb_build_object('chosen', a.chosen, 'correct', a.correct, 'xp', a.xp_awarded) end,
    'correct_index', v_correct, 'explanation', case when a.id is null then null else c.explanation end);
end $$;

create or replace function public.answer_challenge(p_challenge uuid, p_choice integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.challenges%rowtype; v_correct int; v_ok boolean; v_got int := 0; v_kind text;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  perform 1 from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'هذا الحساب محظور'; end if;
  select * into c from public.challenges where id = p_challenge and active;
  if not found then raise exception 'التحدي غير موجود'; end if;
  if c.category = 'daily' and c.active_date <> public.app_today() then raise exception 'انتهى هذا التحدي'; end if;
  if (c.starts_at is not null and c.starts_at > now()) or (c.ends_at is not null and c.ends_at < now()) then
    raise exception 'التحدي غير متاح حالياً';
  end if;
  if p_choice < 0 or p_choice >= array_length(c.options,1) then raise exception 'اختيار غير صالح'; end if;
  if exists (select 1 from public.challenge_attempts where challenge_id = c.id and user_id = uid) then
    raise exception 'لقد شاركت في هذا التحدي مسبقاً';
  end if;
  select correct_index into v_correct from public.challenge_answers where challenge_id = c.id;
  v_ok := (v_correct = p_choice);
  insert into public.challenge_attempts(challenge_id, user_id, chosen, correct) values (c.id, uid, p_choice, v_ok);
  if v_ok then
    v_kind := case when c.category = 'daily' then 'daily_challenge' else 'special_challenge' end;
    v_got := public.ledger(uid, c.xp, v_kind, 'تحدٍ: ' || left(c.question, 40), 'challenge', c.id::text, 'challenge:' || c.id || ':' || uid);
    update public.challenge_attempts set xp_awarded = v_got where challenge_id = c.id and user_id = uid;
    if c.kind = 'dubbing' then perform public.grant_achievement(uid, 'voice'); end if;
  end if;
  return jsonb_build_object('correct', v_ok, 'correct_index', v_correct, 'xp', v_got, 'explanation', c.explanation);
end $$;

-- ============================================================
-- لوحة المتصدرين (الأسبوعي/الشهري يُحسب من السجل: لا حاجة لحذف أي رصيد)
-- ============================================================
create or replace function public.get_leaderboard(p_period text default 'all', p_limit integer default 100)
returns table (rank bigint, user_id uuid, username text, display_name text, avatar_url text, xp bigint,
               level integer, level_name text, tasks_done bigint, equipped_title text, equipped_frame text)
language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_period = 'weekly' then v_from := date_trunc('week', now() at time zone public.app_tz()) at time zone public.app_tz();
  elsif p_period = 'monthly' then v_from := date_trunc('month', now() at time zone public.app_tz()) at time zone public.app_tz();
  elsif p_period = 'all' then v_from := null;
  else raise exception 'فترة غير صالحة'; end if;

  return query
  with scores as (
    select p.id, p.username, p.display_name, p.avatar_url, p.level, p.equipped_title, p.equipped_frame, p.created_at,
      case when v_from is null then p.xp_lifetime::bigint
           else coalesce((select sum(t.amount) from public.xp_transactions t
                           where t.user_id = p.id and t.amount > 0 and t.created_at >= v_from), 0)::bigint end as score,
      (select count(*) from public.task_submissions s
        where s.user_id = p.id and s.status = 'completed' and (v_from is null or s.completed_at >= v_from)) as done
    from public.profiles p where not p.banned
  )
  select row_number() over (order by sc.score desc, sc.created_at)::bigint, sc.id, sc.username, sc.display_name, sc.avatar_url,
         sc.score, sc.level, public.level_name(sc.level), sc.done, sc.equipped_title, sc.equipped_frame
  from scores sc where sc.score > 0 order by 1 limit least(p_limit, 200);
end $$;

-- ============================================================
-- عمليات الإدارة
-- ============================================================
create or replace function public._require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin if not public.is_admin() then raise exception 'غير مصرح'; end if; end $$;

create or replace function public.admin_adjust_xp(p_user uuid, p_delta integer, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if coalesce(trim(p_reason),'') = '' then raise exception 'سبب التعديل مطلوب'; end if;
  perform public.ledger(p_user, p_delta, 'admin_adjust', p_reason, 'admin', null, null, auth.uid(), true, false);
  insert into public.audit_log(actor, action, target, details)
  values (auth.uid(), 'adjust_xp', p_user::text, jsonb_build_object('delta', p_delta, 'reason', p_reason));
end $$;

create or replace function public.admin_set_ban(p_user uuid, p_banned boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_user = auth.uid() then raise exception 'لا يمكنك حظر نفسك'; end if;
  update public.profiles set banned = p_banned, ban_reason = case when p_banned then p_reason else null end where id = p_user;
  insert into public.audit_log(actor, action, target, details)
  values (auth.uid(), case when p_banned then 'ban' else 'unban' end, p_user::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.admin_set_ig_verified(p_user uuid, p_verified boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.profiles set ig_verified = p_verified where id = p_user and instagram_username is not null;
  insert into public.audit_log(actor, action, target) values (auth.uid(), 'set_ig_verified', p_user::text);
end $$;

create or replace function public.admin_review_submission(p_id uuid, p_approve boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.task_submissions%rowtype; t public.tasks%rowtype; v_got int := 0;
begin
  perform public._require_admin();
  select * into s from public.task_submissions where id = p_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if s.status <> 'pending' then raise exception 'تمت مراجعة هذا الطلب مسبقاً'; end if;
  select * into t from public.tasks where id = s.task_id;
  if p_approve then
    v_got := public.ledger(s.user_id, t.xp, 'task_' || t.type, 'مهمة: ' || t.title, 'task', t.id::text,
                           'task:' || t.id || ':' || s.user_id, auth.uid());
    update public.task_submissions set status = 'completed', reviewed_by = auth.uid(), xp_awarded = v_got,
           completed_at = now(), reject_reason = null where id = s.id;
    perform public.notify(s.user_id, 'task', 'تم قبول مهمتك', t.title, '/tasks');
  else
    if coalesce(trim(p_reason),'') = '' then raise exception 'اكتب سبب الرفض'; end if;
    update public.task_submissions set status = 'rejected', reviewed_by = auth.uid(), reject_reason = p_reason where id = s.id;
    perform public.notify(s.user_id, 'task', 'تم رفض مهمتك', t.title || ' — ' || p_reason, '/tasks');
  end if;
  insert into public.audit_log(actor, action, target, details)
  values (auth.uid(), case when p_approve then 'approve_task' else 'reject_task' end, p_id::text, jsonb_build_object('reason', p_reason));
  perform public.check_achievements(s.user_id);
  return jsonb_build_object('xp', v_got);
end $$;

create or replace function public.admin_award_contest(p_challenge uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_xp int; v_q text;
begin
  perform public._require_admin();
  select (value->>'contest_win')::int into v_xp from public.settings where key = 'xp';
  select question into v_q from public.challenges where id = p_challenge;
  if v_q is null then raise exception 'المسابقة غير موجودة'; end if;
  perform public.ledger(p_user, coalesce(v_xp,0), 'contest_win', 'الفوز بمسابقة: ' || left(v_q, 40), 'contest', p_challenge::text,
                        'contest:' || p_challenge || ':' || p_user, auth.uid(), true, false);
  perform public.notify(p_user, 'contest', 'مبروك! فزت بمسابقة', left(v_q, 60), '/challenge');
  insert into public.audit_log(actor, action, target, details)
  values (auth.uid(), 'contest_winner', p_user::text, jsonb_build_object('challenge', p_challenge));
end $$;

create or replace function public.admin_list_users(p_search text default null, p_limit integer default 100)
returns table (id uuid, email text, username text, display_name text, role text, banned boolean, xp_balance integer,
               xp_lifetime integer, level integer, instagram_username text, ig_verified boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
  select p.id, u.email::text, p.username, p.display_name, p.role, p.banned, p.xp_balance, p.xp_lifetime, p.level,
         p.instagram_username, p.ig_verified, p.created_at
  from public.profiles p join auth.users u on u.id = p.id
  where p_search is null or p_search = '' or p.username ilike '%' || p_search || '%'
        or u.email ilike '%' || p_search || '%' or p.instagram_username ilike '%' || p_search || '%'
  order by p.created_at desc limit least(p_limit, 500);
end $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'dau', (select count(*) from public.profiles where last_login_date = public.app_today()),
    'tasks_completed', (select count(*) from public.task_submissions where status = 'completed'),
    'pending_reviews', (select count(*) from public.task_submissions where status = 'pending'),
    'xp_distributed', (select coalesce(sum(amount),0) from public.xp_transactions where amount > 0),
    'xp_spent', (select coalesce(-sum(amount),0) from public.xp_transactions where kind in ('purchase','wheel_cost')),
    'top_posts', coalesce((select jsonb_agg(x) from (
        select po.title, count(*) as completions from public.task_submissions s
        join public.tasks t on t.id = s.task_id join public.ig_posts po on po.id = t.post_id
        where s.status = 'completed' group by po.title order by 2 desc limit 5) x), '[]'::jsonb),
    'top_users', coalesce((select jsonb_agg(x) from (
        select p.username, count(*) as actions from public.xp_transactions t join public.profiles p on p.id = t.user_id
        where t.amount > 0 and t.created_at > now() - interval '7 days' group by p.username order by 2 desc limit 5) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- ============================================================
-- المشغّلات
-- ============================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text := trim(coalesce(new.raw_user_meta_data->>'username', ''));
begin
  if char_length(v_name) < 3 or char_length(v_name) > 20 or v_name ~ '[\s@/\\<>]' then
    raise exception 'الاسم المستعار يجب أن يكون من 3 إلى 20 حرفاً بلا مسافات أو رموز';
  end if;
  if exists (select 1 from public.profiles where lower(username) = lower(v_name)) then
    raise exception 'هذا الاسم المستعار مستخدم';
  end if;
  insert into public.profiles(id, username, display_name) values (new.id, v_name, v_name);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.fanout_task_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(user_id, kind, title, body, link)
  select id, 'new_task', 'مهمة Instagram جديدة', new.title, '/tasks' from public.profiles where not banned;
  return new;
end $$;
create trigger tasks_notify after insert on public.tasks for each row when (new.status = 'active')
  execute function public.fanout_task_notification();

create or replace function public.fanout_challenge_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(user_id, kind, title, body, link)
  select id, 'new_challenge', case when new.category='daily' then 'تحدي اليوم جاهز' else 'تحدٍ جديد' end,
         left(new.question, 80), '/challenge' from public.profiles where not banned;
  return new;
end $$;
create trigger challenges_notify after insert on public.challenges for each row when (new.active)
  execute function public.fanout_challenge_notification();

-- ============================================================
-- العروض
-- ============================================================
create view public.task_overview as
select t.*, po.title as post_title, po.permalink, po.cover_url,
       (select count(*) from public.task_submissions s where s.task_id = t.id and s.status = 'completed') as participants
from public.tasks t join public.ig_posts po on po.id = t.post_id;

-- ============================================================
-- الأمان: RLS + الصلاحيات
-- ============================================================
alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
alter table public.xp_transactions enable row level security;
alter table public.ig_posts enable row level security;
alter table public.tasks enable row level security;
alter table public.task_submissions enable row level security;
alter table public.ig_comments enable row level security;
alter table public.products enable row level security;
alter table public.purchases enable row level security;
alter table public.wheel_spins enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_answers enable row level security;
alter table public.challenge_attempts enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;

-- قراءة عامة للمسجّلين
create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_admin on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_self_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy private_self on public.profile_private for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy tx_read on public.xp_transactions for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy posts_read on public.ig_posts for select to authenticated using (true);
create policy posts_admin on public.ig_posts for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy tasks_read on public.tasks for select to authenticated using (true);
create policy tasks_admin on public.tasks for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy subs_read on public.task_submissions for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy comments_admin on public.ig_comments for select to authenticated using (public.is_admin());
create policy products_read on public.products for select to authenticated using (active or public.is_admin());
create policy products_admin on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy purchases_read on public.purchases for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy purchases_admin_upd on public.purchases for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy spins_read on public.wheel_spins for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy challenges_read on public.challenges for select to authenticated using (active or public.is_admin());
create policy challenges_admin on public.challenges for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy answers_admin on public.challenge_answers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy attempts_read on public.challenge_attempts for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy ach_read on public.achievements for select to authenticated using (true);
create policy ach_admin on public.achievements for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy uach_read on public.user_achievements for select to authenticated using (true);
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy audit_admin on public.audit_log for select to authenticated using (public.is_admin());

-- صلاحيات الجداول: لا كتابة مباشرة إلا ما هو مذكور
revoke all on all tables in schema public from anon, authenticated;
grant select on public.settings, public.profiles, public.profile_private, public.xp_transactions, public.ig_posts,
  public.tasks, public.task_submissions, public.ig_comments, public.products, public.purchases, public.wheel_spins,
  public.challenges, public.challenge_answers, public.challenge_attempts, public.achievements, public.user_achievements,
  public.notifications, public.audit_log, public.task_overview to authenticated;
grant insert, update, delete on public.settings, public.ig_posts, public.tasks, public.products, public.challenges,
  public.challenge_answers, public.achievements to authenticated;           -- محكومة بسياسات المدير
grant update (status, admin_note) on public.purchases to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated; -- لا يستطيع تعديل الرصيد/الدور/الحظر
grant update (read) on public.notifications to authenticated;

-- الدوال: لا أحد ينفّذ الدوال الداخلية مباشرة
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin(), public.app_today(), public.level_for(integer), public.level_name(integer),
  public.claim_daily_login(), public.request_ig_link(text), public.verify_ig_link(), public.start_task(uuid),
  public.verify_comment_task(uuid), public.submit_task_proof(uuid, text, text, boolean), public.buy_product(uuid),
  public.equip_item(text, text), public.spin_wheel(), public.get_daily_challenge(), public.answer_challenge(uuid, integer),
  public.get_leaderboard(text, integer), public.admin_adjust_xp(uuid, integer, text),
  public.admin_set_ban(uuid, boolean, text), public.admin_set_ig_verified(uuid, boolean),
  public.admin_review_submission(uuid, boolean, text), public.admin_award_contest(uuid, uuid),
  public.admin_list_users(text, integer), public.admin_stats() to authenticated;
