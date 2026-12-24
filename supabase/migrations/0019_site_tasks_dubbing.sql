-- Standalone dubbing and in-site tasks. Run after 0018_site_v3.
begin;
create table if not exists public.site_tasks (
  code text primary key, title text not null, description text not null,
  metric text not null check(metric in ('lesson_read','homework','purchase','chat_minutes','login_streak','donation','dubbing')),
  target integer not null check(target>0), points integer not null check(points between 0 and 10000),
  exp integer not null check(exp between 0 and 10000), active boolean not null default true
);
create table if not exists public.site_task_claims (
  user_id uuid references public.profiles(id) on delete cascade, task_code text references public.site_tasks(code),
  claimed_at timestamptz not null default now(), primary key(user_id,task_code)
);
insert into public.site_tasks(code,title,description,metric,target,points,exp) values
 ('read_1','أول درس','افتح درساً في الأكاديمية.','lesson_read',1,10,10),
 ('read_5','قارئ الأكاديمية','افتح خمسة دروس مختلفة.','lesson_read',5,30,25),
 ('hw_1','أول واجب','احصل على قبول أول واجب.','homework',1,15,15),
 ('hw_5','طالب مجتهد','أكمل خمسة واجبات مقبولة.','homework',5,50,40),
 ('buy_1','أول عملية شراء','اشترِ عنصراً من المتجر.','purchase',1,10,5),
 ('chat_10','بداية الحوار','اقضِ 10 دقائق في الدردشة.','chat_minutes',10,15,10),
 ('chat_50','محاور نشيط','اقضِ 50 دقيقة في الدردشة.','chat_minutes',50,30,20),
 ('login_7','أسبوع متواصل','سجّل الدخول سبعة أيام متتالية.','login_streak',7,25,15),
 ('donate_1','أول تبرع','تبرع بالنقاط لعضو آخر.','donation',1,15,10),
 ('dub_1','أول دبلجة','احصل على قبول أول مشاركة دبلجة.','dubbing',1,20,15)
on conflict(code) do nothing;
alter table public.site_tasks enable row level security;
alter table public.site_task_claims enable row level security;
drop policy if exists site_tasks_read on public.site_tasks;
create policy site_tasks_read on public.site_tasks for select to authenticated using(active or public.is_admin());
drop policy if exists site_tasks_admin on public.site_tasks;
create policy site_tasks_admin on public.site_tasks for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists site_task_claims_read on public.site_task_claims;
create policy site_task_claims_read on public.site_task_claims for select to authenticated using(user_id=auth.uid() or public.is_admin());
revoke all on public.site_tasks,public.site_task_claims from anon,authenticated;
grant select,insert,update,delete on public.site_tasks to authenticated;
grant select on public.site_task_claims to authenticated;

create table if not exists public.dubbing_rooms (
  id uuid primary key default gen_random_uuid(), title text not null, video_url text not null check(video_url ~ '^https://'),
  music_url text not null check(music_url ~ '^https://'), script text, points integer not null default 20 check(points between 0 and 10000),
  exp integer not null default 15 check(exp between 0 and 10000), published boolean not null default true,
  source_lesson uuid unique references public.lessons(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.dubbing_submissions (
  id uuid primary key default gen_random_uuid(), room_id uuid not null references public.dubbing_rooms(id),
  user_id uuid not null references public.profiles(id) on delete cascade, audio_path text not null,
  offset_ms integer not null default 0 check(offset_ms between -500 and 500),
  status text not null default 'pending' check(status in ('pending','accepted','redo')),
  feedback text, created_at timestamptz not null default now(), unique(room_id,user_id)
);
insert into public.dubbing_rooms(title,video_url,music_url,script,points,exp,published,source_lesson)
  select title,video_url,music_url,script,points,exp,published,id from public.lessons
  where video_url ~ '^https://' and music_url ~ '^https://' on conflict(source_lesson) do nothing;
alter table public.dubbing_rooms enable row level security;
alter table public.dubbing_submissions enable row level security;
drop policy if exists dubbing_rooms_read on public.dubbing_rooms;
create policy dubbing_rooms_read on public.dubbing_rooms for select to authenticated using(published or public.is_admin());
drop policy if exists dubbing_rooms_admin on public.dubbing_rooms;
create policy dubbing_rooms_admin on public.dubbing_rooms for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists dubbing_submissions_read on public.dubbing_submissions;
create policy dubbing_submissions_read on public.dubbing_submissions for select to authenticated using(user_id=auth.uid() or public.is_admin());
revoke all on public.dubbing_rooms,public.dubbing_submissions from anon,authenticated;
grant select,insert,update,delete on public.dubbing_rooms to authenticated;
grant select on public.dubbing_submissions to authenticated;

create or replace function public.submit_dubbing_room(p_room uuid,p_path text,p_offset integer default 0) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid:=auth.uid(); meta jsonb;
begin
  if u is null or not exists(select 1 from public.profiles where id=u and not banned)
    or not exists(select 1 from public.dubbing_rooms where id=p_room and published)
    or split_part(coalesce(p_path,''),'/',1)<>u::text then raise exception 'المشاركة غير متاحة'; end if;
  select metadata into meta from storage.objects where bucket_id='homework' and name=p_path;
  if meta is null or coalesce((meta->>'size')::bigint,0) not between 1 and 10485760
    or lower(split_part(coalesce(meta->>'mimetype',''),';',1)) not in ('audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav')
    then raise exception 'ملف صوت غير صالح'; end if;
  insert into public.dubbing_submissions(room_id,user_id,audio_path,offset_ms) values(p_room,u,p_path,greatest(-500,least(500,coalesce(p_offset,0))))
  on conflict(room_id,user_id) do update set audio_path=excluded.audio_path,offset_ms=excluded.offset_ms,status='pending',
    feedback=null,created_at=now() where dubbing_submissions.status='redo';
  if not found then raise exception 'المشاركة قيد المراجعة أو مقبولة'; end if;
  insert into public.notifications(user_id,kind,title,body,link)
    select id,'task','دبلجة بانتظار المراجعة',null,'/admin/dubbing' from public.profiles where role='admin' and not banned;
end $$;
create or replace function public.review_dubbing_room(p_id uuid,p_accept boolean,p_feedback text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.dubbing_submissions%rowtype; r public.dubbing_rooms%rowtype; k text;
begin
  perform public._require_admin();
  if p_accept is null or char_length(coalesce(p_feedback,''))>1000 then raise exception 'تقييم غير صالح'; end if;
  select * into s from public.dubbing_submissions where id=p_id for update;
  if not found or s.status<>'pending' then raise exception 'المشاركة غير متاحة'; end if;
  select * into r from public.dubbing_rooms where id=s.room_id;
  update public.dubbing_submissions set status=case when p_accept then 'accepted' else 'redo' end,feedback=p_feedback where id=p_id;
  if p_accept and exists(select 1 from public.profiles where id=s.user_id and not banned) then
    k:='dubroom:'||s.id;
    if r.points>0 then perform public.ledger(s.user_id,r.points,'dubbing_reward','جائزة الدبلجة: '||r.title,null,null,k,auth.uid(),true,false); end if;
    if r.exp>0 then perform public.add_exp(s.user_id,r.exp,'dubbing_reward',k||':exp'); end if;
  end if;
  perform public.notify(s.user_id,'task',case when p_accept then 'قُبلت الدبلجة' else 'أعد تسجيل الدبلجة' end,r.title,'/dubbing');
end $$;
revoke all on function public.submit_dubbing_room(uuid,text,integer),public.review_dubbing_room(uuid,boolean,text) from public,anon;
grant execute on function public.submit_dubbing_room(uuid,text,integer),public.review_dubbing_room(uuid,boolean,text) to authenticated;

-- Academy homework no longer routes to the dubbing workflow.
create or replace function public.submit_academy_file(p_lesson uuid,p_path text,p_kind text,p_offset integer default 0)
returns void language plpgsql security definer set search_path = public as $$
declare meta jsonb; mime text; bytes bigint;
begin
  if not public.lesson_open(p_lesson) or auth.uid() is null or split_part(coalesce(p_path,''),'/',1)<>auth.uid()::text
    or p_kind is null or p_kind not in ('audio','video') then raise exception 'ملف أو درس غير صالح'; end if;
  select metadata into meta from storage.objects where bucket_id='academy-submissions' and name=p_path;
  mime:=lower(split_part(coalesce(meta->>'mimetype',''),';',1)); bytes:=coalesce((meta->>'size')::bigint,0);
  if meta is null or bytes not between 1 and 52428800 or
    (p_kind='audio' and mime not in ('audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav')) or
    (p_kind='video' and mime not in ('video/mp4','video/webm','video/quicktime')) then raise exception 'نوع الملف أو حجمه غير صالح'; end if;
  perform public.submit_homework(p_lesson,p_path,null);
  update public.homework set storage_bucket='academy-submissions',media_kind=p_kind where lesson_id=p_lesson and user_id=auth.uid();
end $$;
revoke execute on function public.submit_dubbing(uuid,text,integer) from public,anon,authenticated;

create or replace function public.site_metric_value(p_user uuid,p_metric text) returns integer
language sql stable security definer set search_path = public as $$
  select case p_metric
    when 'lesson_read' then (select count(*) from public.academy_lesson_views where user_id=p_user)
    when 'homework' then (select count(*) from public.homework where user_id=p_user and status='accepted')
    when 'purchase' then (select count(*) from public.xp_transactions where user_id=p_user and amount<0 and kind in ('purchase','cosmetic_purchase'))
    when 'chat_minutes' then (select coalesce(sum(seconds),0)/60 from public.chat_activity_days where user_id=p_user)
    when 'login_streak' then (select login_streak from public.profiles where id=p_user)
    when 'donation' then (select count(*) from public.xp_transactions where user_id=p_user and kind='donation_out' and amount<0)
    when 'dubbing' then (select count(*) from public.dubbing_submissions where user_id=p_user and status='accepted')
    else 0 end::integer
$$;
revoke all on function public.site_metric_value(uuid,text) from public,anon,authenticated;
create or replace function public.site_task_progress()
returns table(code text,title text,description text,metric text,target integer,points integer,exp integer,progress integer,claimed boolean)
language plpgsql stable security definer set search_path = public as $$
declare u uuid:=auth.uid();
begin
  if u is null then raise exception 'غير مصرح'; end if;
  return query select t.code,t.title,t.description,t.metric,t.target,t.points,t.exp,public.site_metric_value(u,t.metric),
    exists(select 1 from public.site_task_claims c where c.user_id=u and c.task_code=t.code)
    from public.site_tasks t where t.active order by t.metric,t.target,t.code;
end $$;
create or replace function public.claim_site_task(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid:=auth.uid(); t public.site_tasks%rowtype; k text;
begin
  if u is null or not exists(select 1 from public.profiles where id=u and not banned) then raise exception 'غير مصرح'; end if;
  perform 1 from public.profiles where id=u for update;
  select * into t from public.site_tasks where code=p_code and active;
  if not found or public.site_metric_value(u,t.metric)<t.target then raise exception 'لم تكتمل المهمة'; end if;
  insert into public.site_task_claims(user_id,task_code) values(u,t.code) on conflict do nothing;
  if not found then return false; end if;
  k:='site_task:'||u||':'||t.code;
  if t.points>0 then perform public.ledger(u,t.points,'site_task_reward','جائزة: '||t.title,null,null,k,null,true,false); end if;
  if t.exp>0 then perform public.add_exp(u,t.exp,'site_task_reward',k||':exp'); end if;
  perform public.notify(u,'achievement','جائزة المهمة',t.title,'/tasks');
  return true;
end $$;
revoke all on function public.site_task_progress(),public.claim_site_task(text) from public,anon;
grant execute on function public.site_task_progress(),public.claim_site_task(text) to authenticated;
create or replace function public.admin_site_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return jsonb_build_object(
    'users',(select count(*) from public.profiles),
    'active_today',(select count(*) from public.profiles where last_login_date=public.app_today()),
    'homework_accepted',(select count(*) from public.homework where status='accepted'),
    'homework_pending',(select count(*) from public.homework where status='pending'),
    'task_claims',(select count(*) from public.site_task_claims),
    'dubbing_pending',(select count(*) from public.dubbing_submissions where status='pending'),
    'points_distributed',(select coalesce(sum(amount),0) from public.xp_transactions where amount>0 and kind<>'donation_in')
  );
end $$;
revoke all on function public.admin_site_overview() from public,anon;
grant execute on function public.admin_site_overview() to authenticated;

-- Retain historical records while disabling the old Instagram task workflow.
revoke insert,update,delete on public.tasks,public.ig_posts,public.task_submissions from authenticated;
revoke execute on function public.start_task(uuid),public.verify_comment_task(uuid),
  public.submit_task_proof(uuid,text,text,boolean),public.admin_review_submission(uuid,boolean,text),
  public.request_ig_link(text),public.verify_ig_link(),public.link_ig_oauth(uuid,text,text),
  public.admin_set_ig_verified(uuid,boolean) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
