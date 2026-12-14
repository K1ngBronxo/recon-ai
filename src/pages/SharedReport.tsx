// A public, read-only shared report.
//
// This route is deliberately outside `ProtectedRoute`: the whole point of a
// share link is that the recipient does not need an account.
// The server enforces that, not this component — it only ever renders what
// `GET /api/share?id=` hands back, and that endpoint is the sole authority on
// whether a link exists, has expired, or was revoked.
//
// It renders a deliberately reduced view of the report: no chat, no file
// reading, no export. A share link shows a snapshot, not a workspace.

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  FileText,
  Loader2,
  Lock,
  Radar,
  ShieldAlert,
} from "lucide-react";
import { Markdown } from "../lib/markdown";
import { fmtBytes, fmtCount, fmtTime } from "../lib/store";
import { Badge, Card } from "../components/ui";
import { ReconMark } from "../components/ReconMark";

interface SharedPayload {
  report: any;
  createdAt: number;
  expiresAt: number;
}

export default function SharedReport() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [payload, setPayload] = useState<SharedPayload | null>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    if (!id) {
      setState("error");
      setError("No report id in the link.");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
        const json: any = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !json?.report) {
          setState("error");
          setError(json?.message ?? `This report could not be loaded (HTTP ${res.status}).`);
          return;
        }
        setPayload({ report: json.report, createdAt: json.createdAt, expiresAt: json.expiresAt });
        setState("ready");
      } catch (e) {
        if (cancelled) return;
        setState("error");
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="min-h-screen bg-ink-950 text-heading">
      <header className="border-b border-line-200 bg-ink-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 overflow-hidden rounded-xl">
              <ReconMark className="h-full w-full" />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-bold tracking-wide text-heading">
                RECON <span className="text-accent">AI</span>
              </div>
              <div className="text-[9px] uppercase tracking-[0.2em] text-muted">Shared report</div>
            </div>
          </Link>
          <div className="flex items-center gap-2 rounded-full border border-line-300 bg-surface-200 px-3 py-1.5 text-[11.5px] text-muted">
            <Lock size={11} />
            Read-only
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10">
        {state === "loading" && (
          <div className="flex items-center justify-center gap-2 py-24 text-[14px] text-muted">
            <Loader2 size={16} className="animate-spin" />
            Loading report…
          </div>
        )}

        {state === "error" && (
          <Card className="mx-auto max-w-lg p-8 text-center">
            <AlertTriangle size={26} className="mx-auto text-amber-400" />
            <h1 className="mt-4 text-[18px] font-semibold text-heading">This link is not available</h1>
            <p className="mt-2.5 text-[13.5px] leading-relaxed text-muted">{error}</p>
            <p className="mt-3 text-[12px] leading-relaxed text-faint">
              Share links expire after 30 days and can be revoked by their owner. They also stop
              resolving if the service restarts, because shared reports are held in memory until a
              durable store is configured.
            </p>
            <Link
              to="/"
              className="mt-6 inline-flex items-center gap-2 rounded-lg border border-gold-500/30 bg-gold-500/10 px-4 py-2 text-[13px] font-medium text-accent-hi transition hover:bg-gold-500/15"
            >
              <ArrowLeft size={14} />
              Go to RECON AI
            </Link>
          </Card>
        )}

        {state === "ready" && payload && <ReportBody report={payload.report} shared={payload} />}
      </main>
    </div>
  );
}

function ReportBody({ report, shared }: { report: any; shared: SharedPayload }) {
  const r = report ?? {};
  const meta = r.meta ?? {};
  const overview = r.overview ?? {};
  const security = r.security ?? {};
  const findings: any[] = Array.isArray(security.findings) ? security.findings : [];
  const deps = r.dependencies ?? {};

  return (
    <div className="space-y-6">
      <div>
        <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-accent">
          Shared report
        </div>
        <h1 className="mt-2 text-[26px] font-bold tracking-tight text-heading sm:text-[32px]">
          {meta.name || r.name || "Project report"}
        </h1>
        <p className="mt-2 text-[13px] text-muted">
          {meta.source ? `${meta.source} · ` : ""}
          {meta.fileCount ? `${fmtCount(meta.fileCount)} files · ` : ""}
          {meta.totalSize ? `${fmtBytes(meta.totalSize)} · ` : ""}
          shared {fmtTime(shared.createdAt)}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted">Security findings</div>
          <div className="mt-1 text-[22px] font-bold text-heading">{findings.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted">Languages</div>
          <div className="mt-1 text-[22px] font-bold text-heading">
            {(overview.languages ?? []).length}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted">Dependencies</div>
          <div className="mt-1 text-[22px] font-bold text-heading">
            {(deps.deps ?? []).length}
          </div>
        </Card>
      </div>

      {/* Overview */}
      {(overview.languages ?? []).length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<Boxes size={14} />} title="Languages" />
          <div className="mt-3 space-y-2">
            {overview.languages.slice(0, 12).map((l: any) => (
              <div key={l.name} className="flex items-center justify-between text-[13px]">
                <span className="text-heading">{l.name}</span>
                <span className="text-muted">
                  {fmtCount(l.files)} files · {Math.round((l.confidence ?? 0) * 100)}%
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {overview.entryPoints?.length > 0 && (
        <Card className="p-5">
          <SectionTitle icon={<FileText size={14} />} title="Entry points" />
          <ul className="mt-3 space-y-1.5">
            {overview.entryPoints.slice(0, 15).map((e: string) => (
              <li key={e} className="rounded-lg bg-surface-200 px-3 py-1.5 font-mono text-[12px] text-heading">
                {e}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Security */}
      <Card className="p-5">
        <SectionTitle icon={<ShieldAlert size={14} />} title="Security review (heuristic)" />
        {findings.length ? (
          <div className="mt-3 space-y-2">
            {findings.slice(0, 40).map((f, i) => (
              <div key={i} className="rounded-lg border border-line-200 bg-surface-100 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      f.severity === "high"
                        ? "red"
                        : f.severity === "medium"
                          ? "amber"
                          : f.severity === "low"
                            ? "blue"
                            : "gray"
                    }
                  >
                    {f.severity}
                  </Badge>
                  <Badge>{f.category}</Badge>
                  {f.file && (
                    <span className="font-mono text-[11px] text-muted">
                      {f.file}
                      {f.line ? `:${f.line}` : ""}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 text-[13px] text-heading">{f.message}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[13px] text-muted">
            No findings in the sampled files.
          </p>
        )}
      </Card>

      {/* Architecture */}
      {r.architecture?.content && (
        <Card className="p-5">
          <SectionTitle icon={<Radar size={14} />} title="Architecture" />
          <div className="mt-3">
            <Markdown md={r.architecture.content} className="md" />
          </div>
        </Card>
      )}

      {r.quality?.content && (
        <Card className="p-5">
          <SectionTitle icon={<FileText size={14} />} title="Code quality" />
          <div className="mt-3">
            <Markdown md={r.quality.content} className="md" />
          </div>
        </Card>
      )}

      <p className="pb-6 text-center text-[11.5px] leading-relaxed text-faint">
        Shared from RECON AI. Findings are heuristic and AI-assisted — review them before acting.
        Expires {fmtTime(shared.expiresAt)}.
      </p>
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-muted">
      <span className="text-accent">{icon}</span>
      {title}
    </div>
  );
}
