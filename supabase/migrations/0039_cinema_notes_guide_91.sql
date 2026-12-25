begin;
alter table public.chat_notes add column if not exists shape text not null default 'bubble';
create or replace function public.publish_chat_note_v91(p_body text,p_color text,p_audio text,p_shape text,p_hours integer)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_shape not in ('bubble','pill','card') or p_hours not in (1,6,12,24) then raise exception 'إعداد النوت غير صالح'; end if;
 perform public.publish_chat_note(p_body,p_color,p_audio);
 update chat_notes set shape=p_shape,expires_at=now()+make_interval(hours=>p_hours) where user_id=auth.uid();
end $$;
create or replace function public.cinema_reward_preview(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare r cinema_runs%rowtype; c cinema_reward_config%rowtype; w cinema_watch%rowtype;
 seconds_seen integer:=0; audience integer:=0; pts integer; xp integer; hp boolean;
begin
 select * into r from cinema_runs where id=p_session;
 if not found then return null; end if;
 select * into c from cinema_reward_config where singleton;
 select * into w from cinema_watch where run_id=p_session and user_id=auth.uid();
 hp:=r.host_id=auth.uid();
 seconds_seen:=case when hp then r.host_seconds else coalesce(w.seconds,0) end;
 select coalesce(sum(seconds/60),0)::int into audience from cinema_watch where run_id=p_session and user_id<>r.host_id;
 if hp then
  pts:=least(c.max_points,(seconds_seen/60)*c.host_points_min+audience*c.audience_points_min);
  xp:=least(c.max_exp,(seconds_seen/60)*c.host_exp_min+audience*c.audience_exp_min);
 else
  pts:=least(c.max_points,(seconds_seen/60)*c.viewer_points_min);
  xp:=least(c.max_exp,(seconds_seen/60)*c.viewer_exp_min);
 end if;
 return jsonb_build_object('seconds',seconds_seen,'points',pts,'exp',xp,'point_rate',case when hp then c.host_points_min else c.viewer_points_min end,
 'exp_rate',case when hp then c.host_exp_min else c.viewer_exp_min end,'max_points',c.max_points,'max_exp',c.max_exp);
end $$;
grant execute on function public.publish_chat_note_v91(text,text,text,text,integer),public.cinema_reward_preview(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
