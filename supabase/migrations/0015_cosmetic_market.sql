-- Permanent profile cosmetics sold for spendable points.
create table if not exists public.cosmetic_catalog (
  code text primary key,
  kind text not null check (kind in ('theme','frame')),
  name text not null,
  description text not null,
  price integer not null check (price between 0 and 100000000),
  min_level integer not null check (min_level between 1 and 100),
  active boolean not null default true
);
insert into public.cosmetic_catalog(code,kind,name,description,price,min_level) values
 ('theme_01','theme','ضباب الفجر','ألوان فجر هادئة',100,5),
 ('theme_02','theme','محيط النيون','أمواج زرقاء مضيئة',180,10),
 ('theme_03','theme','غابة اليشم','ظلال خضراء عميقة',300,15),
 ('theme_04','theme','أرجوان الليل','ألوان أرجوانية متدرجة',500,20),
 ('theme_05','theme','جمر العنقاء','وهج برتقالي وناري',800,25),
 ('theme_06','theme','بلور الجليد','بلورات سماوية باردة',1200,30),
 ('theme_07','theme','كسوف أحمر','هالة حمراء داكنة',1800,35),
 ('theme_08','theme','شفق القطب','أضواء فيروزية وبنفسجية',2600,40),
 ('theme_09','theme','ذهب الصحراء','تموجات ذهبية دافئة',3800,45),
 ('theme_10','theme','سديم النجوم','سحب كونية ملونة',5500,50),
 ('theme_11','theme','عرش الألماس','أضواء فضية كريستالية',8000,60),
 ('theme_12','theme','بوابة الفراغ','حلقات بنفسجية عميقة',11000,70),
 ('theme_13','theme','تاج الشمس','أشعة شمسية ساطعة',15000,80),
 ('theme_14','theme','مجرة الخلود','نجوم وألوان مجرية',21000,90),
 ('theme_15','theme','ما وراء السماء','طيف كوني متعدد الألوان',30000,100),
 ('frame_01','frame','حلقة الفجر','حلقة رقيقة بلون اللؤلؤ',80,5),
 ('frame_02','frame','موجة النيون','حلقة زرقاء مقسمة',150,10),
 ('frame_03','frame','ورق اليشم','زخارف خضراء',250,15),
 ('frame_04','frame','جوهرة الأرجوان','أحجار بنفسجية',400,20),
 ('frame_05','frame','شرارة اللهب','حلقة برتقالية متوهجة',650,25),
 ('frame_06','frame','بلورة الثلج','زخارف جليدية',1000,30),
 ('frame_07','frame','خاتم الكسوف','حلقة حمراء مزدوجة',1500,35),
 ('frame_08','frame','قوس الشفق','ألوان شفق متعاقبة',2200,40),
 ('frame_09','frame','تاج الكثبان','زخارف ذهبية',3200,45),
 ('frame_10','frame','نجوم السديم','نجوم تحيط بالصورة',4500,50),
 ('frame_11','frame','درع الألماس','أوجه فضية لامعة',6500,60),
 ('frame_12','frame','حلقة الفراغ','حلقات بنفسجية متقطعة',9000,70),
 ('frame_13','frame','تاج الشمس','أشعة ذهبية حول الصورة',12500,80),
 ('frame_14','frame','حارس المجرة','نجوم متعددة الألوان',17500,90),
 ('frame_15','frame','تاج الخلود','تاج وزخارف كونية',25000,100)
on conflict (code) do nothing;

create table if not exists public.cosmetic_ownership (
  user_id uuid not null references public.profiles(id) on delete cascade,
  code text not null references public.cosmetic_catalog(code),
  price_paid integer not null check (price_paid >= 0),
  purchased_at timestamptz not null default now(),
  primary key (user_id, code)
);
alter table public.profiles add column if not exists cosmetic_theme text references public.cosmetic_catalog(code);
alter table public.profiles add column if not exists cosmetic_frame text references public.cosmetic_catalog(code);
alter table public.cosmetic_catalog enable row level security;
alter table public.cosmetic_ownership enable row level security;
drop policy if exists cosmetic_catalog_read on public.cosmetic_catalog;
create policy cosmetic_catalog_read on public.cosmetic_catalog for select to authenticated using (
  active or public.is_admin() or exists (
    select 1 from public.cosmetic_ownership o where o.code = cosmetic_catalog.code and o.user_id = auth.uid()
  )
);
drop policy if exists cosmetic_ownership_read on public.cosmetic_ownership;
create policy cosmetic_ownership_read on public.cosmetic_ownership for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.cosmetic_catalog, public.cosmetic_ownership from anon, authenticated;
grant select on public.cosmetic_catalog, public.cosmetic_ownership to authenticated;

create or replace function public.buy_cosmetic(p_code text, p_price integer) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles%rowtype; item public.cosmetic_catalog%rowtype;
begin
  if uid is null then raise exception 'غير مصرح'; end if;
  select * into item from public.cosmetic_catalog where code = p_code and active for share;
  if not found then raise exception 'التخصيص غير متاح'; end if;
  if p_price is distinct from item.price then raise exception 'تغير السعر، أعد فتح المتجر'; end if;
  select * into p from public.profiles where id = uid and not banned for update;
  if not found then raise exception 'غير مصرح'; end if;
  if p.level < item.min_level then raise exception 'المستوى المطلوب %', item.min_level; end if;
  if exists(select 1 from public.cosmetic_ownership where user_id = uid and code = p_code) then
    raise exception 'تملك هذا التخصيص بالفعل';
  end if;
  if item.price > 0 then
    perform public.ledger(uid, -item.price, 'cosmetic_purchase', 'شراء ' || item.name,
      'cosmetic', p_code, null, uid, false, false);
  end if;
  insert into public.cosmetic_ownership(user_id, code, price_paid) values (uid, p_code, item.price);
end $$;

create or replace function public.equip_cosmetic(p_kind text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lvl integer;
begin
  if p_code is not null then
    perform 1 from public.cosmetic_catalog where code = p_code for share;
    if not found then raise exception 'التخصيص غير موجود'; end if;
  end if;
  select level into lvl from public.profiles where id = uid and not banned for update;
  if not found or p_kind is null or p_kind not in ('theme','frame') then raise exception 'طلب غير صالح'; end if;
  if p_code is not null and not exists (
    select 1 from public.cosmetic_ownership o join public.cosmetic_catalog c on c.code = o.code
    where o.user_id = uid and c.code = p_code and c.kind = p_kind and c.min_level <= lvl
  ) then raise exception 'التخصيص غير مملوك أو المستوى غير كاف'; end if;
  if p_kind = 'theme' then update public.profiles set cosmetic_theme = p_code where id = uid;
  else update public.profiles set cosmetic_frame = p_code where id = uid; end if;
end $$;

create or replace function public.admin_update_cosmetic(p_code text, p_price integer, p_level integer, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_price is null or p_price not between 0 and 100000000 or p_level is null or p_level not between 1 and 100 or p_active is null then
    raise exception 'إعدادات غير صالحة';
  end if;
  update public.cosmetic_catalog set price = p_price, min_level = p_level, active = p_active where code = p_code;
  if not found then raise exception 'التخصيص غير موجود'; end if;
  update public.profiles set cosmetic_theme = null where cosmetic_theme = p_code and level < p_level;
  update public.profiles set cosmetic_frame = null where cosmetic_frame = p_code and level < p_level;
  insert into public.audit_log(actor, action, target, details) values (auth.uid(), 'update_cosmetic', p_code,
    jsonb_build_object('price',p_price,'min_level',p_level,'active',p_active));
end $$;

create or replace function public.get_profile_showcase(p_username text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare base jsonb; p public.profiles%rowtype;
begin
  base := public.get_public_profile(p_username);
  if base is null then return null; end if;
  select * into p from public.profiles where id = (base->>'id')::uuid;
  return base || jsonb_build_object('role',p.role,'exp',p.exp,'xp_balance',p.xp_balance,
    'profile_background',p.profile_background,'display_titles',p.display_titles,'rare_style',p.rare_style,
    'cosmetic_theme',p.cosmetic_theme,'cosmetic_frame',p.cosmetic_frame);
end $$;
create or replace function public.clear_cosmetics_below_level() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.cosmetic_theme is not null and exists (
    select 1 from public.cosmetic_catalog where code = new.cosmetic_theme and min_level > new.level
  ) then new.cosmetic_theme := null; end if;
  if new.cosmetic_frame is not null and exists (
    select 1 from public.cosmetic_catalog where code = new.cosmetic_frame and min_level > new.level
  ) then new.cosmetic_frame := null; end if;
  return new;
end $$;
drop trigger if exists clear_cosmetics_level on public.profiles;
create trigger clear_cosmetics_level before update of level on public.profiles
  for each row execute function public.clear_cosmetics_below_level();
revoke all on function public.clear_cosmetics_below_level() from public, anon, authenticated;
revoke all on function public.buy_cosmetic(text,integer), public.equip_cosmetic(text,text),
  public.admin_update_cosmetic(text,integer,integer,boolean) from public, anon;
grant execute on function public.buy_cosmetic(text,integer), public.equip_cosmetic(text,text),
  public.admin_update_cosmetic(text,integer,integer,boolean) to authenticated;
