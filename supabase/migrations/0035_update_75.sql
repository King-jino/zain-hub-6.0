-- Apply after 0034.
begin;
create or replace function public.can_use_sticker(p_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from chat_stickers s where s.id=p_id and s.active
 and (not s.premium or chat_premium_status()) and (not s.market_only or s.owner_id=auth.uid()
 or exists(select 1 from sticker_licenses l where l.user_id=auth.uid() and l.sticker_id=s.id)))
$$;
create or replace function public.purchase_exp() returns trigger
language plpgsql security definer set search_path=public as $$
declare cap int; daily bigint; weekly bigint; n int;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,750));
 n:=new.grant_value::int;
 select coalesce((value->>'shop_weekly_cap')::int,10000) into cap from settings where key='exp_rules';
 select coalesce(sum(amount),0) into daily from exp_transactions where user_id=new.user_id and kind='shop' and created_at>=day_start(app_today());
 select coalesce(sum(amount),0) into weekly from exp_transactions where user_id=new.user_id and kind='shop' and created_at>now()-interval '7 days';
 if n is null or n<1 or daily+n>1000 then raise exception 'بلغت سقف شراء الخبرة اليومي (1000)'; end if;
 if weekly+n>coalesce(cap,10000) then raise exception 'بلغت سقف شراء الخبرة الأسبوعي'; end if;
 perform add_exp(new.user_id,n,'shop','shop:'||new.id);
 update purchases set status='fulfilled' where id=new.id;
 return new;
end $$;
create function public.shop_exp_limits(p_amount integer default 1) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare u uuid:=auth.uid(); d bigint; w bigint; cap int; dr timestamptz; wr timestamptz;
begin
 if u is null then raise exception 'غير مصرح'; end if;
 select coalesce((value->>'shop_weekly_cap')::int,10000) into cap from settings where key='exp_rules';
 cap:=coalesce(cap,10000);
 select coalesce(sum(amount) filter(where created_at>=day_start(app_today())),0),
 coalesce(sum(amount) filter(where created_at>now()-interval '7 days'),0) into d,w
 from exp_transactions where user_id=u and kind='shop';
 if d+greatest(p_amount,1)>1000 then dr:=day_start(app_today()+1); end if;
 if w+greatest(p_amount,1)>cap then
  select min(t) into wr from (select created_at+interval '7 days' t,
   sum(amount) over(order by created_at,id) released from exp_transactions
   where user_id=u and kind='shop' and created_at>now()-interval '7 days') q
   where released>=w+greatest(p_amount,1)-cap;
 end if;
 return jsonb_build_object('daily_used',d,'daily_cap',1000,'weekly_used',w,'weekly_cap',cap,
 'retry_at',greatest(dr,wr),'possible',greatest(p_amount,1)<=least(1000,cap));
end $$;
create or replace function public.v46_leaderboard(p_kind text,p_limit integer default 100)
returns table(rank bigint,user_id uuid,username text,display_name text,avatar_url text,equipped_frame text,
 level integer,score bigint,lessons_viewed bigint)
language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'غير مصرح'; end if;
 if p_kind='spender' then
 return query with scores as (
 select p.id,p.username,p.display_name,p.avatar_url,p.equipped_frame,p.level,p.created_at,sum(-t.amount)::bigint total
 from profiles p join xp_transactions t on t.user_id=p.id
 where not p.banned and p.role<>'admin' and t.amount<0
 and t.kind in ('purchase','cosmetic_purchase','donation_out','sticker_purchase')
 and t.created_at>=date_trunc('week',now() at time zone app_tz()) at time zone app_tz()
 group by p.id,p.username,p.display_name,p.avatar_url,p.equipped_frame,p.level,p.created_at)
 select row_number() over(order by s.total desc,s.created_at,s.id),s.id,s.username,s.display_name,s.avatar_url,
 s.equipped_frame,s.level,s.total,0::bigint from scores s order by 1 limit greatest(1,least(p_limit,200));
 elsif p_kind='active' then
 return query select row_number() over(order by d.seconds desc,p.created_at,p.id),p.id,p.username,p.display_name,
 p.avatar_url,p.equipped_frame,p.level,d.seconds::bigint,0::bigint from profiles p
 join site_activity_days d on d.user_id=p.id and d.day=app_today()
 where not p.banned and p.role<>'admin' and d.seconds>0 order by 1 limit greatest(1,least(p_limit,200));
 elsif p_kind in ('academy','rich') then return query select * from v3_leaderboard(p_kind,p_limit);
 else raise exception 'تصنيف غير صالح'; end if;
end $$;
insert into achievements(code,name,description,icon,metric,threshold,title) values
 ('cinema_watch_10','مشاهد السينما','مشاهدة 10 دقائق في السينيما','🎬','manual',1,'مشاهد السينما'),
 ('cinema_watch_60','عاشق السينما','مشاهدة 60 دقيقة في السينيما','🍿','manual',1,'عاشق السينما'),
 ('cinema_host_30','مقدم السينما','بث 30 دقيقة في السينيما','🎥','manual',1,'مقدم السينما'),
 ('cinema_audience_10','نجم الشاشة','جمع 10 مشاهدين عبر البثوث','🌟','manual',1,'نجم الشاشة'),
 ('cinema_audience_50','ملك الشاشة','جمع 50 مشاهد في البثوث','👑','manual',1,'ملك الشاشة')
on conflict(code) do nothing;
create function public.cinema_achievements_75() returns trigger
language plpgsql security definer set search_path=public as $$
declare w uuid; mins bigint; audience bigint; hostmins bigint;
begin
 if new.ended_at is null or old.ended_at is not null then return new; end if;
 for w in select user_id from cinema_watch where run_id=new.id union select new.host_id loop
 select coalesce(sum(cw.seconds),0)/60 into mins from cinema_watch cw join cinema_runs r on r.id=cw.run_id
 where cw.user_id=w and r.host_id<>w and r.ended_at is not null;
 if mins>=10 then perform grant_achievement(w,'cinema_watch_10'); end if;
 if mins>=60 then perform grant_achievement(w,'cinema_watch_60'); end if;
 end loop;
 select coalesce(sum(host_seconds),0)/60 into hostmins from cinema_runs where host_id=new.host_id and ended_at is not null;
 select coalesce(sum(cr.viewers),0) into audience from cinema_results cr join cinema_runs r on r.id=cr.run_id
 where r.host_id=new.host_id and cr.user_id=r.host_id and r.ended_at is not null;
 if hostmins>=30 then perform grant_achievement(new.host_id,'cinema_host_30'); end if;
 if audience>=10 then perform grant_achievement(new.host_id,'cinema_audience_10'); end if;
 if audience>=50 then perform grant_achievement(new.host_id,'cinema_audience_50'); end if;
 return new;
end $$;
create trigger cinema_achievements_75 after update of ended_at on cinema_runs for each row execute function cinema_achievements_75();
revoke all on function public.shop_exp_limits(integer),public.cinema_achievements_75() from public,anon;
grant execute on function public.shop_exp_limits(integer) to authenticated;
notify pgrst,'reload schema';
commit;
