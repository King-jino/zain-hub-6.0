-- ============================================================
-- التخزين (Supabase Storage) + دوال إضافية
-- ============================================================

-- التحقق من الاسم المستعار قبل التسجيل (متاح للزوار)
create or replace function public.check_username(p_username text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := trim(coalesce(p_username,''));
begin
  if char_length(v) < 3 or char_length(v) > 20 or v ~ '[\s@/\\<>]' then
    return 'الاسم المستعار يجب أن يكون من 3 إلى 20 حرفاً بلا مسافات أو رموز';
  end if;
  if exists (select 1 from public.profiles where lower(username) = lower(v)) then
    return 'هذا الاسم المستعار مستخدم';
  end if;
  return null;
end $$;
grant execute on function public.check_username(text) to anon, authenticated;

-- ملف شخصي عام (لا يتضمن أي بيانات خاصة)
create or replace function public.get_public_profile(p_username text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into p from public.profiles where lower(username) = lower(p_username) and not banned;
  if not found then return null; end if;
  return jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
    'level', p.level, 'level_name', public.level_name(p.level), 'xp_lifetime', p.xp_lifetime,
    'created_at', p.created_at, 'equipped_title', p.equipped_title, 'equipped_frame', p.equipped_frame,
    'instagram_username', case when p.ig_verified then p.instagram_username end,
    'tasks_done', (select count(*) from public.task_submissions s where s.user_id = p.id and s.status = 'completed'),
    'achievements', coalesce((select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'icon', a.icon, 'description', a.description, 'earned_at', ua.earned_at)
                 order by ua.earned_at) from public.user_achievements ua join public.achievements a on a.code = ua.code where ua.user_id = p.id), '[]'::jsonb));
end $$;
grant execute on function public.get_public_profile(text) to authenticated;

-- ---------- Buckets ----------
insert into storage.buckets (id, name, public) values
  ('avatars','avatars',true), ('covers','covers',true), ('products','products',true),
  ('challenges','challenges',true), ('proofs','proofs',false)
on conflict (id) do nothing;

-- قراءة عامة للصور العامة
create policy "public read media" on storage.objects for select
  using (bucket_id in ('avatars','covers','products','challenges'));

-- الصور الشخصية: كل مستخدم داخل مجلده فقط
create policy "avatar write own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- صور الإدارة
create policy "admin media write" on storage.objects for all to authenticated
  using (bucket_id in ('covers','products','challenges') and public.is_admin())
  with check (bucket_id in ('covers','products','challenges') and public.is_admin());

-- الإثباتات: خاصة. الرفع في مجلد المستخدم، والقراءة له وللمدير
create policy "proof upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "proof read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- إشعارات لحظية داخل الموقع (Realtime)
alter publication supabase_realtime add table public.notifications;
