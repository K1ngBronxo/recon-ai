// One-shot operator helper: applies SCHEMA.sql to the Supabase project and
// reports the resulting tables. NOT part of the app; safe to delete.
// The access token is passed via SUPA_TOKEN env — never committed here.
import { readFileSync } from "node:fs";

const TOKEN = process.env.SUPA_TOKEN || "";
const REF = process.env.SUPA_REF || "";
if (!TOKEN || !REF) {
  console.error("Set SUPA_TOKEN and SUPA_REF");
  process.exit(2);
}

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  return { status: res.status, text };
}

// 1. Apply the schema.
const applied = await sql(readFileSync("SCHEMA.sql", "utf8"));
console.log("apply schema:", applied.status, applied.text.slice(0, 300));

// 2. Confirm the profiles table exists.
const tables = await sql(
  "select table_name from information_schema.tables where table_schema='public' order by table_name;"
);
console.log("tables:", tables.status, tables.text.slice(0, 400));

// 3. Confirm RLS is enabled on public.profiles.
const rls = await sql(
  "select relname, relrowsecurity from pg_class where relname = 'profiles' and relnamespace = (select oid from pg_namespace where nspname='public');"
);
console.log("rls:", rls.status, rls.text.slice(0, 400));
