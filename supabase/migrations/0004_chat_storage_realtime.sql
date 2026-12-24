-- ============================================================
-- 0004: تخزين صور الشات + البث اللحظي (Supabase فقط)
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', true, 3145728, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

create policy "chat public read" on storage.objects for select using (bucket_id = 'chat');
create policy "chat upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "chat delete own or admin" on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- رسائل الشات لحظية
alter publication supabase_realtime add table public.chat_messages;

notify pgrst, 'reload schema';
