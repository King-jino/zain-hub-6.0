-- ZAIN7 HUB 7.0. Apply after 0032.
begin;
alter table public.chat_stickers add column if not exists shape text not null default 'square'
  check(shape in ('square','rectangle','circle'));
create table public.personal_sticker_packs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles(id) on delete cascade,
  name text not null check(char_length(name) between 1 and 40), created_at timestamptz not null default now()
);
create table public.personal_sticker_pack_items (
  pack_id uuid references personal_sticker_packs(id) on delete cascade,
  sticker_id uuid references chat_stickers(id) on delete cascade,
  position integer not null, primary key(pack_id,sticker_id)
);
alter table personal_sticker_packs enable row level security;
alter table personal_sticker_pack_items enable row level security;
revoke all on personal_sticker_packs,personal_sticker_pack_items from anon,authenticated;
create function public.create_shaped_sticker(p_label text,p_path text,p_shape text,p_price integer default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare sid uuid;
begin
  if p_shape is null or p_shape not in ('square','rectangle','circle') then raise exception 'شكل غير صالح'; end if;
  if p_price is not null and (p_price not between 1 and 1000000 or not chat_premium_status())
    then raise exception 'البيع متاح لأصحاب العضوية المميزة بسعر صالح'; end if;
  sid:=create_chat_sticker(p_label,p_path);
  update chat_stickers set shape=p_shape where id=sid;
  if p_price is not null then perform list_sticker_pack(p_label,p_price,array[sid]); end if;
  return sid;
end $$;
create function public.save_personal_sticker_pack(p_id uuid,p_name text,p_ids uuid[])
returns uuid language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); pid uuid:=p_id; n integer:=cardinality(p_ids);
begin
  if not exists(select 1 from profiles where id=u and not banned)
    or char_length(trim(coalesce(p_name,''))) not between 1 and 40 or n is null or n not between 1 and 30
    or (select count(distinct x) from unnest(p_ids) x)<>n
    or exists(select 1 from unnest(p_ids) x where not can_use_sticker(x))
    then raise exception 'بيانات الحزمة غير صالحة'; end if;
  if pid is null then
    if (select count(*) from personal_sticker_packs where user_id=u)>=20 then raise exception 'الحد 20 حزمة شخصية'; end if;
    insert into personal_sticker_packs(user_id,name) values(u,trim(p_name)) returning id into pid;
  else
    update personal_sticker_packs set name=trim(p_name) where id=pid and user_id=u;
    if not found then raise exception 'الحزمة غير متاحة'; end if;
    delete from personal_sticker_pack_items where pack_id=pid;
  end if;
  insert into personal_sticker_pack_items select pid,x,ord::integer from unnest(p_ids) with ordinality a(x,ord);
  return pid;
end $$;
create function public.delete_personal_sticker_pack(p_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  delete from personal_sticker_packs where id=p_id and user_id=auth.uid();
  if not found then raise exception 'الحزمة غير متاحة'; end if;
end $$;
create function public.my_sticker_collections() returns jsonb
language sql stable security definer set search_path=public as $$
  with groups as (
    select 'all'::text id,'كل الملصقات'::text name,0 sort,
      coalesce((select jsonb_agg(to_jsonb(s) order by s.label) from chat_stickers s where can_use_sticker(s.id)),'[]'::jsonb) items
    union all
    select 'system','الأساسية',1,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from chat_stickers s where s.owner_id is null and can_use_sticker(s.id)),'[]'::jsonb)
    union all
    select 'mine','من صنعي',2,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from chat_stickers s where s.owner_id=auth.uid() and can_use_sticker(s.id)),'[]'::jsonb)
    union all
    select 'personal:'||p.id,p.name,3,coalesce((select jsonb_agg(to_jsonb(s) order by i.position)
      from personal_sticker_pack_items i join chat_stickers s on s.id=i.sticker_id
      where i.pack_id=p.id and can_use_sticker(s.id)),'[]'::jsonb)
      from personal_sticker_packs p where p.user_id=auth.uid()
    union all
    select 'bought:'||l.id,l.title,4,coalesce((select jsonb_agg(to_jsonb(s) order by s.label)
      from sticker_listing_items i join chat_stickers s on s.id=i.sticker_id
      where i.listing_id=l.id and can_use_sticker(s.id)),'[]'::jsonb)
      from sticker_purchases b join sticker_listings l on l.id=b.listing_id where b.buyer_id=auth.uid()
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'items',items) order by sort,name),'[]'::jsonb)
  from groups where auth.uid() is not null and (sort in (0,3) or jsonb_array_length(items)>0)
$$;
revoke all on function public.create_shaped_sticker(text,text,text,integer),
  public.save_personal_sticker_pack(uuid,text,uuid[]),public.delete_personal_sticker_pack(uuid),public.my_sticker_collections() from public,anon;
grant execute on function public.create_shaped_sticker(text,text,text,integer),
  public.save_personal_sticker_pack(uuid,text,uuid[]),public.delete_personal_sticker_pack(uuid),public.my_sticker_collections() to authenticated;
notify pgrst,'reload schema';
commit;
