-- RECON AI — Supabase schema for auth profiles.
--
-- Apply once, in the Supabase SQL editor (or `supabase db push`).
--
-- The app is free and open source and keeps no server-side billing or
-- entitlement state. This schema exists only so a signed-in user can keep a
-- display name and avatar alongside their Supabase auth account, which in turn
-- lets saved analyses and share links belong to that account.
--
-- SECURITY MODEL
-- Row-level security is enabled and the only policies granted are for the owning
-- user, using their own JWT. A browser holding the anon key can read and write
-- only its own row. Nothing else has access.
--
-- RE-RUN THIS FILE after pulling a change to it. The `create table if not
-- exists` statement is a no-op on an existing database, but the policy
-- statements below are not.

create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '',
  email      text not null default '',
  photo_url  text,
  created_at timestamptz not null default now(),
  last_login timestamptz
);
alter table public.profiles enable row level security;

drop policy if exists "own profile select" on public.profiles;
create policy "own profile select" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
