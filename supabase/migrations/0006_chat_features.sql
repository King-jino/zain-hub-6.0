-- ميزات الشات: صوت، تفاعلات، منشن، تثبيت (آمن لإعادة التنفيذ)
update storage.buckets set allowed_mime_types =
  array['image/png','image/jpeg','image/webp','image/gif','audio/webm','audio/mp4','audio/ogg']
where id = 'chat';

alter table public.chat_messages add column if not exists pinned_at timestamptz;

create table if not exists public.chat_reactions (
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','😂','👍','🔥','😮','😢')),
  primary key (message_id, user_id)
);
alter table public.chat_reactions enable row level security;
drop policy if exists reactions_read on public.chat_reactions;
create policy reactions_read on public.chat_reactions for select to authenticated using (true);
revoke all on public.chat_reactions from anon, authenticated;
grant select on public.chat_reactions to authenticated;

create or replace function public.react_message(p_id bigint, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and not banned) then raise exception 'غير مصرح'; end if;
  if exists (select 1 from public.chat_mutes where user_id = uid and until > now()) then raise exception 'أنت مكتوم مؤقتاً من الشات'; end if;
  if not exists (select 1 from public.chat_messages where id = p_id and not deleted) then raise exception 'الرسالة غير موجودة'; end if;
  delete from public.chat_reactions where message_id = p_id and user_id = uid and emoji = p_emoji;
  if found then return; end if;
  insert into public.chat_reactions(message_id, user_id, emoji) values (p_id, uid, p_emoji)
  on conflict (message_id, user_id) do update set emoji = excluded.emoji;
end $$;

create or replace function public.pin_message(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  update public.chat_messages set pinned_at = case when pinned_at is null then now() end where id = p_id and not deleted;
end $$;

create or replace function public.notify_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(user_id, kind, title, body, link)
  select p.id, 'chat_mention', 'ذكرك أحدهم في الشات', left(new.body, 60), '/chat'
  from public.profiles p
  where p.id <> new.user_id and lower(p.username) in
    (select lower(rtrim(m[1], '.')) from regexp_matches(new.body, '@([^[:space:]@،,!?؟:]+)', 'g') m)
  limit 5;
  return new;
end $$;
drop trigger if exists chat_mentions_t on public.chat_messages;
create trigger chat_mentions_t after insert on public.chat_messages for each row execute function public.notify_mentions();

revoke execute on function public.react_message(bigint,text), public.pin_message(bigint), public.notify_mentions() from public, anon, authenticated;
grant execute on function public.react_message(bigint,text), public.pin_message(bigint) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.chat_reactions;
exception when duplicate_object then null; end $$;
notify pgrst, 'reload schema';
