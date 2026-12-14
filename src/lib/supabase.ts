// Supabase browser client.
//
// REPLACES firebase.ts. The anon key is public by design — it identifies the
// project, and row-level security (not key secrecy) is what protects the data.

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

export class SupabaseConfigError extends Error {
  constructor() {
    super(
      "Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the deployment environment and redeploy."
    );
    this.name = "SupabaseConfigError";
  }
}

export function supabaseEnv(): { url: string; anonKey: string } | null {
  if (!SUPABASE_URL || !ANON_KEY) return null;
  return { url: SUPABASE_URL, anonKey: ANON_KEY };
}

export function isSupabaseConfigured(): boolean {
  return supabaseEnv() !== null;
}

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const env = supabaseEnv();
  if (!env) throw new SupabaseConfigError();
  client = createClient(env.url, env.anonKey, {
    auth: {
      // The session survives reloads and is refreshed automatically by the
      // SDK before expiry; tokens are kept in localStorage so a signed-in
      // user is not signed out by opening a new tab.
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

/** The current session's access token, or null when signed out. */
export async function currentAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export type { Session };
