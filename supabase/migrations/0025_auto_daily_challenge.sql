-- تحدي يومي تلقائي (أكمل الفراغ) من محتوى الدروس المنشورة
create or replace function public.make_lesson_challenge() returns void
language plpgsql security definer set search_path = public as $$
declare today date := public.app_today(); r record; answer text; wrong text[]; opts text[]; q text; new_id uuid;
  stop text[] := array['التي','الذي','الذين','عندما','يمكن','خلال','أيضا','أيضاً','لذلك','حتى','هناك','بعض','بين','هذه','عليك','يجب','الى','إلى','على','لأن','مثلا','مثلاً'];
  trim_chars text := '.,،؛;:!?؟()[]«»"''*_#-…';
begin
  perform pg_advisory_xact_lock(hashtext('lesson_challenge'));
  -- تحدي الإدارة له الأولوية، ولا ننشئ أكثر من تحدٍ في اليوم
  if exists(select 1 from challenges where category = 'daily' and active_date = today) then return; end if;
  for r in
    select l.title, s.sentence from lessons l
    cross join lateral (
      select trim(regexp_replace(regexp_replace(x, '\*\*|__|_|#|^\s*-\s+', '', 'g'), '\s+', ' ', 'g')) as sentence
      from regexp_split_to_table(coalesce(l.body,''), '[\n\r.!?؟]+') x
    ) s
    where l.published and length(s.sentence) between 20 and 200
      and array_length(string_to_array(s.sentence, ' '), 1) >= 5 and s.sentence !~ 'https?://'
    -- الجمل التي لم تُستعمل أولاً، ثم ترتيب يتغير كل يوم
    order by exists(select 1 from challenge_answers ca join challenges c on c.id = ca.challenge_id
                    where c.explanation = s.sentence), md5(s.sentence || today::text)
    limit 30
  loop
    select w into answer from (select btrim(x, trim_chars) w from unnest(string_to_array(r.sentence, ' ')) x) t
      where length(w) >= 4 and not w = any(stop) order by random() limit 1;
    continue when answer is null;
    select array_agg(w) into wrong from (
      select w from (
        select distinct btrim(x, trim_chars) w from lessons l,
          regexp_split_to_table(coalesce(l.body,''), '\s+') x where l.published
      ) d where length(w) >= 4 and not w = any(stop) and position(w in r.sentence) = 0 and w !~ 'https?:'
      order by random() limit 3
    ) t;
    continue when coalesce(array_length(wrong, 1), 0) < 3;
    select array_agg(o order by random()) into opts from unnest(wrong || answer) o;
    q := 'أكمل الفراغ من درس «' || r.title || '»: ' || replace(r.sentence, answer, '_____');
    insert into challenges(category, kind, question, options, explanation, xp, active_date)
      values ('daily', 'quote', q, opts, r.sentence, 10, today) returning id into new_id;
    insert into challenge_answers(challenge_id, correct_index) values (new_id, array_position(opts, answer) - 1);
    return;
  end loop;
end $$;
revoke all on function public.make_lesson_challenge() from public, anon, authenticated;

create or replace function public.get_daily_challenge() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.challenges%rowtype; a public.challenge_attempts%rowtype; v_correct int;
begin
  if uid is not null then perform public.make_lesson_challenge(); end if;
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
