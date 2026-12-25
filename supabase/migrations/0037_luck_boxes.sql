begin;
insert into settings(key,value) values('luck_boxes','{"cost":10,"daily":5,"prizes":[{"label":"لا شيء","xp":0,"weight":40},{"label":"5 نقاط","xp":5,"weight":35},{"label":"20 نقطة","xp":20,"weight":20},{"label":"100 نقطة","xp":100,"weight":5}]}'::jsonb)
on conflict(key) do nothing;
create function public.open_luck_box() returns jsonb language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); cfg jsonb; prize jsonb; item jsonb; total numeric:=0; roll numeric; acc numeric:=0;
 cost int; cap int; used int; balance int; xp int; label text;
begin
 select xp_balance into balance from profiles where id=u and not banned for update;
 if not found then raise exception 'الحساب غير متاح'; end if;
 select value into cfg from settings where key='luck_boxes';
 cost:=(cfg->>'cost')::int;cap:=(cfg->>'daily')::int;
 if cost is null or cost<0 or cap is null or cap<1 then raise exception 'إعدادات الصناديق غير صالحة'; end if;
 select count(*) into used from notifications where user_id=u and kind='luck_box' and created_at>=day_start(app_today());
 if used>=cap then raise exception 'انتهت محاولات اليوم'; end if;
 if balance<cost then raise exception 'رصيد النقاط غير كاف'; end if;
 for item in select * from jsonb_array_elements(cfg->'prizes') loop
  if (item->>'weight')::numeric<0 or (item->>'xp')::int<0 then raise exception 'جائزة غير صالحة'; end if;
  total:=total+(item->>'weight')::numeric;
 end loop;
 if total is null or total<=0 then raise exception 'أوزان الجوائز غير صالحة'; end if;
 roll:=random()*total;
 for item in select * from jsonb_array_elements(cfg->'prizes') loop
  acc:=acc+(item->>'weight')::numeric;
  if roll<acc then prize:=item;exit;end if;
 end loop;
 xp:=(prize->>'xp')::int;label:=prize->>'label';
 if xp is null or label is null then raise exception 'جائزة غير صالحة'; end if;
 if cost>0 then perform ledger(u,-cost,'luck_box_cost','فتح صندوق الحظ','luck_box',null,null,null,false,false); end if;
 if xp>0 then perform ledger(u,xp,'luck_box','جائزة صندوق الحظ','luck_box',null,null,null,true,false); end if;
 perform notify(u,'luck_box','صندوق الحظ',label,'/arcade');
 return jsonb_build_object('label',label,'xp',xp,'cost',cost,'left',cap-used-1);
end $$;
notify pgrst,'reload schema';
commit;
