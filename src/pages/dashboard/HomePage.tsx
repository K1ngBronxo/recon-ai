import { Link } from "react-router-dom";
import { ArrowRight, Clock, FileText, Sparkles, Workflow } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { fmtTime, loadHistory } from "../../lib/store";

export function HomePage() {
  const { user, profile } = useAuth();
  const history = loadHistory();
  const firstName = (profile?.name || user?.name || "there").split(" ")[0];

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-accent">
            Welcome back
          </div>
          <h1 className="mt-1.5 text-[26px] font-bold tracking-tight text-heading sm:text-[30px]">
            {firstName}
          </h1>
          <p className="mt-1 text-[14px] text-muted">
            Your AI-powered project intelligence workspace.
          </p>
        </div>
      </div>

      {/* Quick actions */}
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Link
          to="/app"
          className="group rounded-2xl border border-line-300 bg-gradient-to-b from-gold-500/[0.12] to-transparent p-5 transition-all hover:-translate-y-0.5 hover:border-gold-500/45"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-500/15 text-accent">
              <Sparkles size={18} />
            </div>
            <ArrowRight size={16} className="text-accent/60 transition group-hover:translate-x-1 group-hover:text-accent-hi" />
          </div>
          <div className="mt-4 text-[15px] font-semibold text-heading">Open Main Tool</div>
          <div className="mt-1 text-[13px] leading-relaxed text-muted">
            Analyze any project — folder, ZIP, GitHub, APK or EXE.
          </div>
        </Link>

        <Link
          to="/dashboard/history"
          className="group rounded-2xl border border-line-200 bg-surface-100 p-5 transition-all hover:-translate-y-0.5 hover:border-line-500"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-300 text-heading">
              <Clock size={18} />
            </div>
            <ArrowRight size={16} className="text-faint transition group-hover:translate-x-1 group-hover:text-accent-hi" />
          </div>
          <div className="mt-4 text-[15px] font-semibold text-heading">Recent analyses</div>
          <div className="mt-1 text-[13px] leading-relaxed text-muted">
            {history.length ? `${history.length} project${history.length === 1 ? "" : "s"} in your history.` : "No analyses yet — your history lives here."}
          </div>
        </Link>

        <Link
          to="/dashboard/settings"
          className="group rounded-2xl border border-line-200 bg-surface-100 p-5 transition-all hover:-translate-y-0.5 hover:border-line-500"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-300 text-heading">
              <Workflow size={18} />
            </div>
            <ArrowRight size={16} className="text-faint transition group-hover:translate-x-1 group-hover:text-accent-hi" />
          </div>
          <div className="mt-4 text-[15px] font-semibold text-heading">Configure your AI</div>
          <div className="mt-1 text-[13px] leading-relaxed text-muted">
            Choose your model & provider, or bring your own API key.
          </div>
        </Link>
      </div>

      {/* Recent activity */}
      <div className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-heading">Recent activity</h2>
          <Link to="/dashboard/history" className="text-[13px] text-accent hover:text-accent-hi">
            View all
          </Link>
        </div>

        {history.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-line-300 bg-surface-50 px-6 py-14 text-center">
            <FileText size={26} className="text-faint" />
            <div className="mt-3 text-[15px] font-medium text-heading">No analyses yet</div>
            <p className="mt-1 max-w-sm text-[13px] text-muted">
              Open the Main Tool, import a project, and your activity will show up here.
            </p>
            <Link
              to="/app"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent text-accent-ink px-5 py-2.5 text-[13.5px] font-semibold text-accent-ink transition hover:bg-accent-hi"
            >
              <Sparkles size={14} />
              Start an analysis
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {history.slice(0, 6).map((p) => (
              <Link
                key={p.id}
                to="/app"
                className="group rounded-2xl border border-line-200 bg-surface-100 p-4 transition-all hover:border-gold-500/30"
              >
                <div className="flex items-center gap-2">
                  <span className="text-accent">{p.label}</span>
                </div>
                <div className="mt-2 truncate text-[14px] font-medium text-heading">{p.name}</div>
                <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-faint">
                  <span>{p.languages.slice(0, 2).map((l) => l.name).join(", ") || "—"}</span>
                  <span className="text-faint">·</span>
                  <span>{fmtTime(p.importedAt)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
