-- Run this in the Supabase SQL editor for your project.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- A user may only read/update their own profile row.
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- Username -> email lookups (needed to sign in with a username) and
-- profile creation on registration are done from server actions using
-- the service role key, which bypasses RLS, so no extra policies are
-- required for those operations.
