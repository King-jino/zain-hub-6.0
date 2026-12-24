-- التحدي الخماسي: 5 أسئلة من الدروس، وقت من الخادم، إعادة بأسئلة جديدة، ترتيب وجوائز
create table if not exists public.daily_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null, step int not null default 0, correct int not null default 0,
  ms bigint not null default 0, score int, finished_at timestamptz, created_at timestamptz not null default now()
);
create unique index if not exists daily_runs_open on public.daily_runs(user_id, day) where finished_at is null;
create table if not exists public.daily_run_questions (
  run_id uuid not null references public.daily_runs(id) on delete cascade, idx int not null,
  sentence text not null, question text not null, options text[] not null, correct int not null,
  shown_at timestamptz, primary key(run_id, idx)
);
create table if not exists public.daily_prize_days (day date primary key);
alter table public.daily_runs enable row level security;
alter table public.daily_run_questions enable row level security;
alter table public.daily_prize_days enable row level security;
revoke all on public.daily_runs, public.daily_run_questions, public.daily_prize_days from anon, authenticated;

-- ترتيب اليوم: أفضل محاولة لكل عضو (الأكثر صحة ثم الأسرع)
create or replace function public.daily_ranking(p_day date)
returns table(rank bigint, user_id uuid, username text, correct int, ms bigint, score int)
language sql stable security definer set search_path = public as $$
  select row_number() over (order by b.score desc, b.ms, b.finished_at), b.user_id, p.username, b.correct, b.ms, b.score
  from (select distinct on (r.user_id) r.* from daily_runs r where r.day = p_day and r.finished_at is not null
        order by r.user_id, r.score desc, r.ms, r.finished_at) b
  join profiles p on p.id = b.user_id and not p.banned
$$;

-- جوائز الثلاثة الأوائل عن الأيام المنتهية (الخمسة كلها صحيحة)، مرة واحدة لكل يوم
create or replace function public.pay_daily_winners() returns void
language plpgsql security definer set search_path = public as $$
declare d date; w record; prize int;
begin
  for d in select distinct r.day from daily_runs r where r.day < public.app_today()
           and not exists(select 1 from daily_prize_days x where x.day = r.day) loop
    insert into daily_prize_days(day) values (d) on conflict do nothing;
    if not found then continue; end if;
    for w in select * from daily_ranking(d) k where k.correct = 5 order by k.rank limit 3 loop
      prize := (array[100, 60, 30])[(select count(*) from daily_ranking(d) k where k.correct = 5 and k.rank <= w.rank)];
      perform ledger(w.user_id, prize, 'daily_prize', 'جائزة أسرع تحدٍ ' || d, 'daily_run', d::text, 'daily_prize:' || d || ':' || w.user_id);
      perform notify(w.user_id, 'challenge', 'ربحت جائزة التحدي', '+' || prize || ' نقطة', '/challenge');
    end loop;
  end loop;
end $$;

create or replace function public.start_daily_run() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); today date := public.app_today(); run uuid; s record; answer text; wrong text[]; opts text[]; n int := 0;
  stop text[] := array['التي','الذي','الذين','عندما','يمكن','خلال','أيضا','أيضاً','لذلك','حتى','هناك','بعض','بين','هذه','يجب','إلى','على','لأن'];
  trim_chars text := '.,،؛;:!?؟()[]«»"''*_#-…';
begin
  perform 1 from profiles where id = uid and not banned for update;
  if not found then raise exception 'يجب تسجيل الدخول بحساب غير محظور'; end if;
  if exists(select 1 from daily_runs where user_id = uid and day = today and finished_at is null) then return; end if;
  insert into daily_runs(user_id, day) values (uid, today) returning id into run;
  for s in
    select * from (
      select distinct on (x.sentence) x.title, x.sentence from (
        select l.title, trim(regexp_replace(regexp_replace(p, '\*\*|__|_|#|^\s*-\s+', '', 'g'), '\s+', ' ', 'g')) sentence
        from lessons l, regexp_split_to_table(coalesce(l.body,''), '[\n\r.!?؟]+') p where l.published
      ) x where length(x.sentence) between 20 and 200 and array_length(string_to_array(x.sentence, ' '), 1) >= 5 and x.sentence !~ 'https?://'
    ) u
    -- الجمل التي لم يرها العضو أولاً
    order by (select count(*) from daily_run_questions q join daily_runs r on r.id = q.run_id
              where r.user_id = uid and q.sentence = u.sentence), random()
  loop
    exit when n = 5;
    select w into answer from (select btrim(p, trim_chars) w from unnest(string_to_array(s.sentence, ' ')) p) t
      where length(w) >= 4 and not w = any(stop) order by random() limit 1;
    continue when answer is null;
    select array_agg(w) into wrong from (select w from (
        select distinct btrim(p, trim_chars) w from lessons l, regexp_split_to_table(coalesce(l.body,''), '\s+') p where l.published
      ) d where length(w) >= 4 and not w = any(stop) and position(w in s.sentence) = 0 and w !~ 'https?:' order by random() limit 3) t;
    continue when coalesce(array_length(wrong, 1), 0) < 3;
    select array_agg(o order by random()) into opts from unnest(wrong || answer) o;
    insert into daily_run_questions(run_id, idx, sentence, question, options, correct) values
      (run, n, s.sentence, 'من درس «' || s.title || '»: ' || replace(s.sentence, answer, '_____'), opts, array_position(opts, answer) - 1);
    n := n + 1;
  end loop;
  if n < 5 then raise exception 'محتوى الدروس لا يكفي بعد لإنشاء 5 أسئلة'; end if;
end $$;

-- الحالة الحالية. عرض السؤال يبدأ عداده
create or replace function public.daily_run_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); today date := public.app_today(); r daily_runs%rowtype; q daily_run_questions%rowtype; question jsonb;
begin
  if uid is null then raise exception 'يجب تسجيل الدخول'; end if;
  perform pay_daily_winners();
  select * into r from daily_runs where user_id = uid and day = today order by created_at desc, (finished_at is null) desc limit 1;
  if r.id is not null and r.finished_at is null then
    update daily_run_questions set shown_at = coalesce(shown_at, clock_timestamp()) where run_id = r.id and idx = r.step returning * into q;
    question := jsonb_build_object('run', r.id, 'index', r.step, 'text', q.question, 'options', q.options,
      'elapsed', r.ms + (extract(epoch from clock_timestamp() - q.shown_at) * 1000)::bigint);
  end if;
  return jsonb_build_object('question', question,
    'last', case when r.finished_at is null then null else jsonb_build_object('correct', r.correct, 'ms', r.ms, 'score', r.score) end,
    'ranking', (select coalesce(jsonb_agg(k order by k.rank), '[]') from daily_ranking(today) k where k.rank <= 10 or k.user_id = uid),
    'me', uid);
end $$;

create or replace function public.answer_daily_run(p_run uuid, p_index int, p_choice int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r daily_runs%rowtype; q daily_run_questions%rowtype; ok boolean; got int := 0;
begin
  select * into r from daily_runs where id = p_run and user_id = uid for update;
  if not found or r.finished_at is not null or r.step <> p_index or r.day <> public.app_today() then raise exception 'هذا السؤال لم يعد متاحاً'; end if;
  if exists(select 1 from profiles where id = uid and banned) then raise exception 'هذا الحساب محظور'; end if;
  select * into q from daily_run_questions where run_id = r.id and idx = p_index;
  if q.shown_at is null or p_choice is null or p_choice not between 0 and 3 then raise exception 'اختيار غير صالح'; end if;
  ok := p_choice = q.correct;
  r.ms := r.ms + (extract(epoch from clock_timestamp() - q.shown_at) * 1000)::bigint;
  r.correct := r.correct + ok::int;
  r.step := r.step + 1;
  if r.step = 5 then
    r.finished_at := clock_timestamp();
    r.score := r.correct * 1000 + greatest(0, 999 - (r.ms / 1000)::int);
  end if;
  update daily_runs set ms = r.ms, correct = r.correct, step = r.step, finished_at = r.finished_at, score = r.score where id = r.id;
  -- النقاط عند إنهاء الخمسة، ومرة واحدة في اليوم
  if r.step = 5 and r.correct > 0 then
    got := ledger(uid, r.correct * 10, 'daily_five', 'التحدي الخماسي', 'daily_run', r.id::text, 'daily_five:' || r.day || ':' || uid);
  end if;
  return jsonb_build_object('correct', ok, 'correct_index', q.correct, 'done', r.step = 5, 'points', got);
end $$;

revoke all on function public.daily_ranking(date), public.pay_daily_winners(), public.start_daily_run(), public.daily_run_state(), public.answer_daily_run(uuid,int,int) from public, anon, authenticated;
grant execute on function public.start_daily_run(), public.daily_run_state(), public.answer_daily_run(uuid,int,int) to authenticated;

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

drop function if exists public.make_lesson_challenge();
