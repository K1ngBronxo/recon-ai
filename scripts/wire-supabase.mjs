// One-shot operator helper: reads the Supabase project's API keys via the
// Management API and streams them into `vercel env add` without ever printing
// a secret. NOT part of the app; safe to delete.
import { execFileSync } from "node:child_process";

const TOKEN = process.env.SUPA_TOKEN || "";
const REF = process.env.SUPA_REF || "";
if (!TOKEN || !REF) {
  console.error("Set SUPA_TOKEN and SUPA_REF");
  process.exit(2);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys`, {
  headers: { Authorization: `Bearer ${TOKEN}` },
});
if (!res.ok) {
  console.error("api-keys failed:", res.status, await res.text());
  process.exit(1);
}
const keys = await res.json();
const service = keys.find((k) => k.name === "service_role" || k.type === "service_role");
if (!service?.api_key) {
  console.error("no service_role key in response; key names present:", keys.map((k) => k.name ?? k.type));
  process.exit(1);
}

const url = `https://${REF}.supabase.co`;

function vercelAdd(name, value) {
  execFileSync("npx.cmd", ["vercel", "env", "add", name, "production"], {
    input: value,
    stdio: ["pipe", "inherit", "inherit"],
    shell: true,
  });
}

vercelAdd("SUPABASE_URL", url);
console.log("SUPABASE_URL set to", url);
vercelAdd("SUPABASE_SERVICE_ROLE_KEY", service.api_key);
console.log("SUPABASE_SERVICE_ROLE_KEY set (value hidden)");
