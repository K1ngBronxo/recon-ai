// One-shot smoke test: proves the Supabase profiles table and its RLS policy
// are reachable with the expected access model. Fetches keys in memory, never
// prints them, and leaves no test data behind.
const TOKEN = process.env.SUPA_TOKEN || "";
const REF = process.env.SUPA_REF || "";
if (!TOKEN || !REF) {
  console.error("Set SUPA_TOKEN and SUPA_REF");
  process.exit(2);
}

const keysRes = await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys`, {
  headers: { Authorization: `Bearer ${TOKEN}` },
});
const keys = await keysRes.json();
const service = keys.find((k) => k.name === "service_role" || k.type === "service_role");
if (!service?.api_key) {
  console.error("no service_role key found");
  process.exit(1);
}
const H = { apikey: service.api_key, Authorization: `Bearer ${service.api_key}`, "Content-Type": "application/json" };
const base = `https://${REF}.supabase.co/rest/v1`;

// 1. Confirm public.profiles is reachable via service_role.
const r = await fetch(`${base}/profiles?select=id&limit=1`, { headers: H });
console.log("service_role read of profiles:", r.status, r.ok ? "ok" : await r.text());

// 2. Confirm anon key without a user session cannot read anyone's profile.
const anon = keys.find((k) => k.name === "anon" || k.type === "anon");
if (anon?.api_key) {
  const denied = await fetch(`${base}/profiles?select=id`, {
    headers: { apikey: anon.api_key, Authorization: `Bearer ${anon.api_key}` },
  });
  const rows = denied.status === 200 ? await denied.json().catch(() => null) : null;
  const ok = denied.status === 401 || denied.status === 403 || (Array.isArray(rows) && rows.length === 0);
  console.log("anon read of profiles:", denied.status, ok ? "blocked or empty (RLS active)" : "UNEXPECTED - CHECK RLS");
}
