// Generic Supabase PostgREST helper for optional server-side storage.
//
// Uses the server-only service-role key (never prefixed VITE_ and never shipped
// to the browser). When SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is unset,
// every helper returns a clean no-op / null so callers degrade gracefully.

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_KEY_ALT || "";

export function supabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_KEY);
}

export type SupabaseBackend = "supabase" | "none";

export function activeDurableBackend(): SupabaseBackend {
  return supabaseConfigured() ? "supabase" : "none";
}

export function restUrl(path: string, query?: Record<string, string>): string {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${path}`);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
  return url.toString();
}

export function restHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    "Content-Type": "application/json",
    "Accept-Profile": "public",
    "Content-Profile": "public",
    ...extra,
  };
}

/** Fetch wrapper that never throws: every caller treats failure as "fall back". */
export async function call(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; json: any }> {
  try {
    const res = await fetch(url, init);
    let json: any = null;
    if (res.status !== 204) {
      json = await res.json().catch(() => null);
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  }
}

/** Read one JSONB record from a table whose rows are `{ uid, data }`. */
export async function supabaseGetJson<T>(table: string, uid: string): Promise<T | null> {
  if (!supabaseConfigured()) return null;
  const res = await call(
    restUrl(table, {
      uid: `eq.${encodeURIComponent(uid)}`,
      select: "data",
      limit: "1",
    }),
    { method: "GET", headers: restHeaders() }
  );
  if (!res.ok || !Array.isArray(res.json) || res.json.length === 0) return null;
  return (res.json[0]?.data ?? null) as T | null;
}

/** Upsert one JSONB record into a `{ uid, data }` table. */
export async function supabasePutJson<T>(table: string, uid: string, value: T): Promise<boolean> {
  if (!supabaseConfigured()) return false;
  const res = await call(restUrl(table), {
    method: "POST",
    headers: restHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify({ uid, data: value, updated_at: new Date().toISOString() }),
  });
  return res.ok;
}

/** Delete rows for a uid from a `{ uid }` table. */
export async function supabaseDelete(table: string, uid: string): Promise<boolean> {
  if (!supabaseConfigured()) return false;
  const res = await call(restUrl(table, { uid: `eq.${encodeURIComponent(uid)}` }), {
    method: "DELETE",
    headers: restHeaders({ Prefer: "return=minimal" }),
  });
  return res.ok;
}
