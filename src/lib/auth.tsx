// Authentication context — Supabase email + password + Google OAuth.
//
// REPLACES the Firebase Auth provider entirely. Sign-up is email + password
// with an optional display name; sessions persist and refresh automatically
// via the Supabase SDK. Google sign-in uses the standard Supabase OAuth
// redirect flow (no popups, no authorized-domain allowlist to maintain).
//
// The profile lives in the `profiles` table (RLS: a user reads and writes
// only their own row) and replaces what Firestore used to hold.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import {
  getSupabase,
  isSupabaseConfigured,
  SupabaseConfigError,
} from "./supabase";

export interface AuthUser {
  id: string;
  email: string;
  /** Display name: profile first, then the signup metadata, then the email. */
  name: string;
  photoURL: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  profile: { name: string; email: string; photoURL: string; createdAt: number | null } | null;
  loading: boolean;
  configured: boolean;
  signUp: (email: string, password: string, name: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signInWithGoogle: () => Promise<string | null>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Map a Supabase auth error to a message a user can act on. */
export function authErrorMessage(message: string | undefined | null): string {
  const m = (message || "").toLowerCase();
  if (m.includes("invalid login credentials")) return "That email and password combination is not right.";
  if (m.includes("email not confirmed")) return "This account's email has not been confirmed yet. Contact support if you did not receive the email.";
  if (m.includes("user already registered") || m.includes("already been registered")) return "An account with this email already exists. Sign in instead.";
  if (m.includes("password") && m.includes("least")) return "That password is too short — use at least 8 characters.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (m.includes("unable to validate email") || m.includes("invalid email")) return "That email address does not look valid.";
  if (m.includes("provider is not enabled") || m.includes("unsupported provider") || m.includes("provider is disabled"))
    return "Google sign-in is not enabled on this deployment yet — please use email and password.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Network error — check your internet connection and try again.";
  return message || "Authentication failed. Please try again.";
}

/** Create or update the profile row. Never blocks sign-in on failure. */
async function ensureProfile(user: User): Promise<void> {
  try {
    const db = getSupabase();
    const row = {
      id: user.id,
      email: user.email ?? "",
      name:
        (user.user_metadata?.name as string | undefined) ||
        (user.user_metadata?.full_name as string | undefined) ||
        (user.email?.split("@")[0] ?? "User"),
      last_login: new Date().toISOString(),
    };
    await db.from("profiles").upsert(row, { onConflict: "id" });
  } catch {
    // RLS or a transient failure must not break the session; the profile
    // simply shows fallbacks until the next sign-in.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthContextValue["profile"]>(null);
  const [loading, setLoading] = useState(true);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }
    const db = getSupabase();

    db.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: sub } = db.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => sub.subscription.unsubscribe();
  }, [configured]);

  // Load (or create) the profile whenever the signed-in user changes.
  useEffect(() => {
    const user = session?.user ?? null;
    if (!user) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    (async () => {
      await ensureProfile(user);
      if (cancelled) return;
      try {
        const { data } = await getSupabase().from("profiles").select("*").eq("id", user.id).maybeSingle();
        if (cancelled) return;
        setProfile(
          data
            ? {
                name: data.name || user.email?.split("@")[0] || "User",
                email: data.email || user.email || "",
                photoURL: data.photo_url || "",
                createdAt: data.created_at ? Date.parse(data.created_at) : null,
              }
            : {
                name: user.email?.split("@")[0] || "User",
                email: user.email || "",
                photoURL: "",
                createdAt: null,
              }
        );
      } catch {
        if (!cancelled) {
          setProfile({ name: user.email?.split("@")[0] || "User", email: user.email || "", photoURL: "", createdAt: null });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  const signUp = useCallback(
    async (email: string, password: string, name: string) => {
      if (!configured) throw new SupabaseConfigError();
      const { data, error } = await getSupabase().auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() } },
      });
      if (error) return { error: authErrorMessage(error.message), needsConfirmation: false };
      // mailer_autoconfirm is on, so a session usually arrives immediately.
      const needsConfirmation = !data.session;
      return { error: null, needsConfirmation };
    },
    [configured]
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!configured) throw new SupabaseConfigError();
      const { error } = await getSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      return error ? authErrorMessage(error.message) : null;
    },
    [configured]
  );

  /** Redirect flow: the browser leaves for Google and returns to this origin. */
  const signInWithGoogle = useCallback(async () => {
    if (!configured) throw new SupabaseConfigError();
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/dashboard` },
    });
    return error ? authErrorMessage(error.message) : null;
  }, [configured]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    await getSupabase().auth.signOut();
  }, [configured]);

  const resetPassword = useCallback(
    async (email: string) => {
      if (!configured) throw new SupabaseConfigError();
      const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      return error ? authErrorMessage(error.message) : null;
    },
    [configured]
  );

  const authUser: AuthUser | null = session?.user
    ? {
        id: session.user.id,
        email: session.user.email ?? "",
        name:
          profile?.name ||
          (session.user.user_metadata?.name as string | undefined) ||
          session.user.email?.split("@")[0] ||
          "User",
        photoURL: profile?.photoURL || "",
      }
    : null;

  return (
    <AuthContext.Provider
      value={{ user: authUser, profile, loading, configured, signUp, signIn, signInWithGoogle, signOut, resetPassword }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
