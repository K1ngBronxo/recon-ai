// One-shot: configure Supabase Auth for the app and create the profiles table.
import { readFileSync } from "node:fs";

const TOKEN = process.env.SUPA_TOKEN || "";
const REF = process.env.SUPA_REF || "";
if (!TOKEN || !REF) {
  console.error("Set SUPA_TOKEN and SUPA_REF");
  process.exit(2);
}
const api = (path, init) =>
  fetch(`https://api.supabase.com/v1/projects/${REF}${path}`, {
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    ...init,
  });

// 1. Auth config: instant signup (no confirmation-email dependency on the
// built-in SMTP, which is rate-limited to a handful of messages per hour),
// and production URLs for any future emails/redirects.
const cfgRes = await api("/config/auth", {
  method: "PATCH",
  body: JSON.stringify({
    site_url: "https://recona1.vercel.app",
    redirect_urls: ["https://recona1.vercel.app/**", "http://localhost:5173/**"],
    mailer_autoconfirm: true,
  }),
});
console.log("auth config:", cfgRes.status, cfgRes.status === 204 ? "updated" : await cfgRes.text());

// 2. Profiles table (replaces the Firestore users collection).
const sql = readFileSync("SCHEMA.sql", "utf8")
  .split("-- >8---")
  .pop(); // everything (single file), kept simple below
const profilesSql = `
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '',
  email      text not null default '',
  photo_url  text,
  created_at timestamptz not null default now(),
  last_login timestamptz
);
alter table public.profiles enable row level security;

-- Each user reads and maintains their own profile row with their own JWT.
drop policy if exists "own profile select" on public.profiles;
create policy "own profile select" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
`;
const profRes = await api("/database/query", {
  method: "POST",
  body: JSON.stringify({ query: profilesSql }),
});
console.log("profiles table:", profRes.status, profRes.status === 201 ? "created" : (await profRes.text()).slice(0, 300));

// 3. Confirm.
const check = await api("/database/query", {
  method: "POST",
  body: JSON.stringify({
    query: "select table_name from information_schema.tables where table_schema='public' order by table_name;",
  }),
});
console.log("tables now:", (await check.json()).map((r) => r.table_name).join(", "));
