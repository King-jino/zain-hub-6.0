-- Scoped, revocable credentials for Android notification checks.
create table if not exists public.android_devices (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists android_devices_user_idx on public.android_devices(user_id);
alter table public.android_devices enable row level security;
revoke all on public.android_devices from anon, authenticated;
grant all on public.android_devices to service_role;
