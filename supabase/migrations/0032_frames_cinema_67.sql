-- ZAIN7 HUB 6.7. Apply after 0031.
begin;
update public.profiles set equipped_frame=null where cosmetic_frame is not null and equipped_frame is not null;
create function public.single_profile_frame() returns trigger language plpgsql set search_path=public as $$
begin
  if new.equipped_frame is not null and new.cosmetic_frame is not null then
    if new.equipped_frame is distinct from old.equipped_frame
      and new.cosmetic_frame is not distinct from old.cosmetic_frame then
      new.cosmetic_frame:=null;
    else
      new.equipped_frame:=null;
    end if;
  end if;
  return new;
end $$;
create trigger single_profile_frame_t before update of equipped_frame,cosmetic_frame on public.profiles
  for each row execute function public.single_profile_frame();
create function public.chat_member_frames(p_room uuid,p_users uuid[]) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_object_agg(p.id::text,p.cosmetic_frame),'{}'::jsonb)
  from profiles p where room_access(p_room) and p.id=any(p_users[1:200]) and not p.banned and p.cosmetic_frame is not null
$$;
create or replace function public.chat_read_markers(p_room uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('message_id',c.message_id,'user_id',p.id,
    'name',coalesce(p.display_name,p.username),'avatar_url',p.avatar_url)), '[]'::jsonb)
  from chat_read_cursors c join profiles p on p.id=c.user_id join chat_messages m on m.id=c.message_id
  where c.room_id=p_room and c.user_id<>auth.uid() and c.user_id<>m.user_id and room_access(p_room)
$$;
create or replace function public.cinema_start(p_source text,p_video text default null) returns uuid
language plpgsql security definer set search_path=public as $$
declare sid uuid:=gen_random_uuid(); old_id uuid; old_beat timestamptz;
begin
  if not exists(select 1 from profiles where id=auth.uid() and not banned and level>=15)
    then raise exception 'بدء البث متاح من المستوى 15'; end if;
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
  return sid;
end $$;
create or replace function public.cinema_update(p_session uuid,p_playing boolean,p_position integer) returns void
language plpgsql security definer set search_path=public as $$
begin
  update cinema_session set playing=p_playing,position_seconds=greatest(0,least(coalesce(p_position,0),86400)),
    changed_at=now(),heartbeat=now() where host_id=auth.uid() and session_id=p_session;
  if not found then raise exception 'البث غير متاح'; end if;
  update cinema_watch set last_tick=now() where run_id=p_session;
end $$;
revoke all on function public.chat_member_frames(uuid,uuid[]),public.single_profile_frame() from public,anon;
grant execute on function public.chat_member_frames(uuid,uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
