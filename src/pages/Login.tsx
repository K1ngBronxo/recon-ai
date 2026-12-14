// Sign in / sign up.
//
// Email + password on Supabase, plus Google OAuth. One screen, three modes:
// sign in, create an account, and reset a forgotten password. Google uses the
// standard Supabase redirect flow — no popups, no authorized-domain
// allowlist to maintain.

import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2, Lock, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "../lib/auth";
import { cn } from "../components/ui";
import { ReconMark } from "../components/ReconMark";

type Mode = "signin" | "signup" | "reset";

const FIELD =
  "w-full rounded-xl border border-line-300 bg-surface-200 px-4 py-3 text-[14px] text-heading placeholder:text-faint outline-none transition focus:border-gold-500/50 focus:bg-surface-300";

function GoogleIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.06L5.84 9.9C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

export default function Login() {
  const { user, loading, configured, signIn, signUp, signInWithGoogle, resetPassword } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) navigate("/dashboard", { replace: true });
  }, [loading, user, navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "signin") {
        const err = await signIn(email, password);
        if (err) setError(err);
        else navigate("/dashboard", { replace: true });
      } else if (mode === "signup") {
        if (password.length < 8) {
          setError("Choose a password of at least 8 characters.");
          return;
        }
        const res = await signUp(email, password, name);
        if (res.error) setError(res.error);
        else if (res.needsConfirmation)
          setNotice("Account created. Check your inbox to confirm the address, then sign in.");
        else navigate("/dashboard", { replace: true });
      } else {
        const err = await resetPassword(email);
        if (err) setError(err);
        else {
          setNotice("If an account exists for that email, a reset link is on its way.");
          setMode("signin");
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    setError(null);
    setNotice(null);
    try {
      const err = await signInWithGoogle();
      if (err) {
        setError(err);
        setGoogleBusy(false);
      }
      // On success the browser navigates away to Google, so no state reset.
    } catch {
      setError("Network error — check your internet connection and try again.");
      setGoogleBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-ink-950 px-5 py-12 text-heading">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute left-1/2 top-[-220px] h-[460px] w-[720px] -translate-x-1/2 rounded-full bg-gold-500/[0.07] blur-[120px]" />
        <div className="absolute inset-0 bg-grid opacity-50" />
      </div>

      <Link to="/" className="absolute left-5 top-5 flex items-center gap-1.5 text-[13px] text-muted transition hover:text-accent-hi">
        <ArrowLeft size={14} />
        Back to home
      </Link>

      <div className="w-full max-w-md">
        <div className="rounded-3xl border border-line-300 bg-ink-900/80 p-8 shadow-[0_30px_80px_rgba(0,0,0,0.5)] backdrop-blur-md sm:p-10">
          <div className="flex flex-col items-center text-center">
            <div className="h-14 w-14 overflow-hidden rounded-2xl">
              <ReconMark className="h-full w-full" />
            </div>
            <h1 className="mt-5 text-[24px] font-bold tracking-tight text-heading">
              {mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : "Welcome back"}
            </h1>
            <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-muted">
              {mode === "signup"
                ? "One account for your saved analyses, share links and every report you run."
                : mode === "reset"
                  ? "We will email you a link to choose a new password."
                  : "Sign in to your RECON AI workspace."}
            </p>
          </div>

          {!configured && (
            <div className="mt-6 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3 text-[12.5px] leading-relaxed text-amber-700 dark:text-amber-300">
              <p>
                Optional sign-in is not configured on this deployment. Set VITE_SUPABASE_URL and
                VITE_SUPABASE_ANON_KEY to enable accounts and share links.
              </p>
              <Link
                to="/app"
                className="mt-2 inline-block font-medium text-accent-hi underline underline-offset-2"
              >
                Continue to the workspace without an account →
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={google}
            disabled={!configured || googleBusy}
            className="mt-8 inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-line-300 bg-surface-200 px-6 py-3 text-[14px] font-medium text-heading transition hover:bg-surface-400 disabled:opacity-60"
          >
            {googleBusy ? <Loader2 size={16} className="animate-spin" /> : <GoogleIcon />}
            Continue with Google
          </button>

          <div className="mt-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-surface-400" />
            <span className="text-[11px] uppercase tracking-wider text-faint">or with email</span>
            <div className="h-px flex-1 bg-surface-400" />
          </div>

          <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
            {mode === "signup" && (
              <label className="relative block">
                <UserRound size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  className={cn(FIELD, "pl-10")}
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
            )}
            <label className="relative block">
              <Mail size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
              <input
                className={cn(FIELD, "pl-10")}
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            {mode !== "reset" && (
              <label className="relative block">
                <Lock size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  className={cn(FIELD, "pl-10")}
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  placeholder={mode === "signup" ? "Create a password (8+ characters)" : "Password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </label>
            )}

            <button
              type="submit"
              disabled={busy || !configured}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent text-accent-ink px-6 py-3.5 text-[15px] font-semibold text-accent-ink transition hover:bg-accent-hi disabled:opacity-60"
            >
              {busy ? <Loader2 size={17} className="animate-spin" /> : <ShieldCheck size={16} />}
              {mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Sign in"}
            </button>
          </form>

          {error && (
            <p className="mt-4 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-4 py-3 text-[12.5px] leading-relaxed text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          {notice && (
            <p className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-4 py-3 text-[12.5px] leading-relaxed text-emerald-700 dark:text-emerald-300">
              {notice}
            </p>
          )}

          <div className="mt-6 space-y-2 border-t border-line-200 pt-5 text-center text-[13px]">
            {mode === "signin" && (
              <>
                <button onClick={() => { setMode("signup"); setError(null); }} className="text-accent-hi hover:text-accent-hi">
                  New here? Create an account
                </button>
                <button onClick={() => { setMode("reset"); setError(null); }} className="block w-full text-[12px] text-muted hover:text-heading">
                  Forgot your password?
                </button>
              </>
            )}
            {mode === "signup" && (
              <button onClick={() => { setMode("signin"); setError(null); }} className="text-accent-hi hover:text-accent-hi">
                Already have an account? Sign in
              </button>
            )}
            {mode === "reset" && (
              <button onClick={() => { setMode("signin"); setError(null); }} className="text-accent-hi hover:text-accent-hi">
                Back to sign in
              </button>
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-[12px] text-faint">
          Passwords are hashed and salted by Supabase Auth. We never see them.{" "}
          <Link to="/privacy" className="text-accent/80 hover:text-accent-hi">
            How your data is handled
          </Link>
        </p>
      </div>
    </div>
  );
}
