begin;
create table if not exists public.login_streak_extra (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 broken_days integer not null default 0, repairs integer not null default 0,
 milestones integer[] not null default '{}'
);
alter table public.login_streak_extra enable row level security;
create or replace function public.claim_daily_login() returns jsonb
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; s login_streak_extra%rowtype;
 d date:=public.app_today(); n integer; reward integer; got integer; bonus integer:=0;
 m integer; milestones integer[]:=array[3,7,15,30,60,90,180,365];
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u for update;
 if not found or p.banned then raise exception 'الحساب غير متاح'; end if;
 insert into login_streak_extra(user_id) values(u) on conflict do nothing;
 select * into s from login_streak_extra where user_id=u for update;
 if p.last_login_date=d then return jsonb_build_object('claimed',false,'streak',p.login_streak); end if;
 if p.last_login_date=d-1 then n:=p.login_streak+1;
 else
  if p.last_login_date is not null and p.login_streak>0 then
   update login_streak_extra set broken_days=greatest(broken_days,p.login_streak) where user_id=u;
  end if;
  n:=1;
 end if;
 update profiles set last_login_date=d,login_streak=n where id=u;
 select coalesce((value->>'daily_login')::integer,0) into reward from settings where key='xp';
 got:=public.ledger(u,coalesce(reward,0),'daily_login','تسجيل الدخول اليومي','login',d::text,'login:'||u||':'||d);
 foreach m in array milestones loop
  if n>=m and not m=any(s.milestones) then
   bonus:=bonus+ m*5;
   update login_streak_extra set milestones=array_append(milestones,m) where user_id=u;
   perform public.ledger(u,m*5,'login_milestone','إنجاز سلسلة الدخول','login_milestone',m::text,'login-milestone:'||u||':'||m);
  end if;
 end loop;
 perform public.check_achievements(u);
 return jsonb_build_object('claimed',true,'streak',n,'xp',got,'bonus',bonus);
end $$;
create or replace function public.login_streak_status() returns jsonb
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; s login_streak_extra%rowtype;
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u;
 select * into s from login_streak_extra where user_id=u;
 return jsonb_build_object('days',p.login_streak,'broken',coalesce(s.broken_days,0),
  'cost',least(1000000,round(30*power(1.5::numeric,least(coalesce(s.repairs,0),30)))::integer),
  'milestones',coalesce(s.milestones,'{}'::integer[]));
end $$;
create or replace function public.repair_login_streak() returns jsonb
language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); p profiles%rowtype; s login_streak_extra%rowtype; cost integer;
begin
 if u is null then raise exception 'يجب تسجيل الدخول'; end if;
 select * into p from profiles where id=u for update;
 select * into s from login_streak_extra where user_id=u for update;
 if not found or s.broken_days<=0 then raise exception 'لا توجد سلسلة لإصلاحها'; end if;
 if p.last_login_date is distinct from public.app_today() then raise exception 'سجل الدخول اليوم أولاً'; end if;
 cost:=least(1000000,round(30*power(1.5::numeric,least(s.repairs,30)))::integer);
 perform public.ledger(u,-cost,'streak_repair','إصلاح سلسلة الدخول','streak',null,null,null,false,false);
 update profiles set login_streak=p.login_streak+s.broken_days where id=u;
 update login_streak_extra set broken_days=0,repairs=repairs+greatest(1,s.broken_days/7) where user_id=u;
 return public.login_streak_status();
end $$;
grant execute on function public.claim_daily_login(),public.login_streak_status(),public.repair_login_streak() to authenticated;
update storage.buckets set allowed_mime_types=case when allowed_mime_types is null then null else
 array(select distinct unnest(allowed_mime_types || array['audio/aac','audio/flac','audio/amr','audio/aiff','audio/3gpp'])) end
 where id='academy-submissions';
create or replace function public.submit_academy_files(p_lesson uuid,p_paths text[],p_kinds text[],p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); i integer; meta jsonb; mime text; bytes bigint; hid uuid;
begin
  if u is null or not public.can_study() or not public.lesson_open(p_lesson)
    or coalesce(cardinality(p_paths),0) not between 1 and 5
    or cardinality(p_paths) is distinct from cardinality(p_kinds)
    or (select count(distinct x) from unnest(p_paths) x)<>cardinality(p_paths)
    or (select count(*) from unnest(p_kinds) x where x='audio')>4
    or (select count(*) from unnest(p_kinds) x where x='video')>1
    or char_length(coalesce(p_note,''))>500 then raise exception 'بيانات التسليم غير صالحة'; end if;
  for i in 1..cardinality(p_paths) loop
    if p_paths[i] is null or split_part(p_paths[i],'/',1)<>u::text or p_kinds[i] is null
      or p_kinds[i] not in ('audio','video') then raise exception 'ملف غير صالح'; end if;
    select metadata into meta from storage.objects where bucket_id='academy-submissions' and name=p_paths[i];
    mime:=lower(split_part(coalesce(meta->>'mimetype',''),';',1));
    bytes:=coalesce((meta->>'size')::bigint,0);
    if meta is null or bytes not between 1 and 52428800
      or (p_kinds[i]='audio' and mime not in ('audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-wav','audio/aac','audio/flac','audio/amr','audio/aiff','audio/3gpp'))
      or (p_kinds[i]='video' and mime not in ('video/mp4','video/webm','video/quicktime'))
      then raise exception 'نوع الملف أو حجمه غير صالح'; end if;
  end loop;
  perform public.submit_homework(p_lesson,p_paths[1],p_note);
  update homework set storage_bucket='academy-submissions',media_kind=p_kinds[1]
    where lesson_id=p_lesson and user_id=u returning id into hid;
  delete from homework_media where homework_id=hid;
  for i in 1..cardinality(p_paths) loop
    insert into homework_media values(hid,i,p_paths[i],p_kinds[i]);
  end loop;
end $$;

create or replace function public.chat_last_previews(p_rooms uuid[])
returns table(room_id uuid,body text,created_at timestamptz)
language sql stable security definer set search_path=public as $$
 select distinct on (m.room_id) m.room_id,
 case when m.sticker_id is not null then 'ملصق' when m.image_url is not null then 'مرفق' else left(m.body,120) end,m.created_at
 from chat_messages m where m.room_id=any(p_rooms) and room_access(m.room_id) and not m.deleted
 order by m.room_id,m.id desc
$$;
create or replace function public.notify_room_message_96() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if new.deleted then return new; end if;
 insert into notifications(user_id,kind,title,body,link)
 select rm.user_id,'chat_message','رسالة دردشة جديدة',
 coalesce(nullif(left(new.body,120),''),'مرفق جديد'),'/chat?room='||new.room_id
 from room_members rm where rm.room_id=new.room_id and rm.user_id<>new.user_id
 and room_access(new.room_id,rm.user_id);
 return new;
end $$;
drop trigger if exists notify_room_message_96 on public.chat_messages;
create trigger notify_room_message_96 after insert on public.chat_messages
 for each row execute function public.notify_room_message_96();
grant execute on function public.chat_last_previews(uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
