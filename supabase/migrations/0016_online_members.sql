-- Private Realtime Presence for signed-in, non-banned members.
drop policy if exists online_members_read on realtime.messages;
create policy online_members_read on realtime.messages for select to authenticated using (
  (select realtime.topic()) = 'online-members' and extension = 'presence'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and not p.banned)
);
drop policy if exists online_members_write on realtime.messages;
create policy online_members_write on realtime.messages for insert to authenticated with check (
  (select realtime.topic()) = 'online-members' and extension = 'presence'
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and not p.banned)
);
