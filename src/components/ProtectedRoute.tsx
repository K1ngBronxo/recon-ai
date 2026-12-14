import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ArrowRight, Loader2, Radar } from "lucide-react";
import { useAuth } from "../lib/auth";

function FullScreenLoader({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950 text-heading">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-500/25 bg-gold-500/10">
        <Radar size={26} className="animate-spinSlow text-accent" />
      </div>
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <Loader2 size={14} className="animate-spin" />
        {message}
      </div>
    </div>
  );
}

/** Guards private routes: redirects unauthenticated users to the landing page. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading, configured } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullScreenLoader message="Checking your session…" />;
  }

  if (!configured) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ink-950 px-5 text-heading">
        <div className="w-full max-w-md rounded-2xl border border-line-300 bg-ink-900/80 p-8 text-center shadow-card">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-gold-500/25 bg-gold-500/10">
            <Radar size={24} className="text-accent" />
          </div>
          <h1 className="mt-4 text-[18px] font-semibold text-heading">Accounts are not configured</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Sign-in and the dashboard are optional and require{" "}
            <code className="font-mono text-[12px] text-heading">VITE_SUPABASE_URL</code> and{" "}
            <code className="font-mono text-[12px] text-heading">VITE_SUPABASE_ANON_KEY</code>. The
            analysis workspace works fully without an account.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/app"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[13px] font-semibold text-accent-ink transition hover:bg-accent-hi"
            >
              Open the workspace
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-line-300 bg-surface-200 px-4 py-2.5 text-[13px] font-medium text-heading transition hover:border-gold-500/40 hover:text-accent-hi"
            >
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
