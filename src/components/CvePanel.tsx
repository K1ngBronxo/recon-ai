// CVE and outdated-dependency panel.
//
// Runs against `POST /api/cve`, which queries OSV.dev and the npm registry.
// Server-side so our outbound request volume stays cached, polite, and
// rate-limited per IP — no sign-in required.
//
// It deliberately reports three separate things and never merges them:
//   * vulnerable  — OSV has an advisory matching this exact version,
//   * outdated    — a newer version exists (not the same as a security problem),
//   * no advisory — OSV had nothing (not the same as safe).

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, Loader2, Package, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ProjectAnalysis } from "../lib/types";
import { Badge, Card, cn, EmptyState } from "./ui";

interface Vulnerability {
  package: string;
  version: string;
  id: string;
  summary: string;
  severity: "critical" | "high" | "medium" | "low" | "unknown";
  aliases: string[];
  url?: string;
}

interface OutdatedInfo {
  package: string;
  current: string;
  latest: string;
  majorBehind: boolean;
}

interface CveResult {
  checked: number;
  truncated: boolean;
  findings: Vulnerability[];
  outdated: OutdatedInfo[];
  clear: string[];
  /** Packages whose lookup failed — neither vulnerable nor confirmed clear. */
  unchecked?: string[];
  counts: { critical: number; high: number; medium: number; low: number };
  note: string;
}

const SEV_TONE: Record<Vulnerability["severity"], "red" | "amber" | "blue" | "gray"> = {
  critical: "red",
  high: "red",
  medium: "amber",
  low: "blue",
  unknown: "gray",
};

export function CvePanel({ analysis }: { analysis: ProjectAnalysis }) {
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [result, setResult] = useState<CveResult | null>(null);
  const [error, setError] = useState("");

  const packages = analysis.deps.map((d) => ({
    name: d.name,
    version: d.version,
    ecosystem: ecosystemFor(d.manifest),
  }));
  const checkable = packages.filter((p) => p.version && !/^[\^~>=<*]/.test(p.version));

  const run = useCallback(async () => {
    if (!checkable.length) {
      setState("ready");
      setResult(null);
      return;
    }
    setState("loading");
    setError("");
    try {
      const res = await fetch("/api/cve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packages: checkable.slice(0, 60) }),
      });
      const json: any = await res.json().catch(() => null);
      if (!res.ok) {
        setState("error");
        setError(json?.message ?? `The check failed (HTTP ${res.status}).`);
        return;
      }
      setResult(json as CveResult);
      setState("ready");
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [checkable]);

  useEffect(() => {
    if (state === "idle") void run();
    // Only on first mount; the button re-runs it explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!checkable.length) {
    return (
      <EmptyState
        icon={<Package size={22} />}
        title="No checkable versions"
        body="Vulnerability data is matched against exact versions. This project's manifests use ranges, or no dependencies were parsed, so there is nothing to look up yet."
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px] text-heading">
            <ShieldCheck size={15} className="text-accent" />
            {state === "loading"
              ? `Checking ${checkable.length} package${checkable.length === 1 ? "" : "s"} against OSV.dev...`
              : result
                ? `Checked ${result.checked} package${result.checked === 1 ? "" : "s"}`
                : "Dependency vulnerability check"}
          </div>
          <button
            onClick={() => void run()}
            disabled={state === "loading"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-300 bg-surface-200 px-3 py-1.5 text-[12px] text-heading transition hover:border-gold-500/40 hover:text-accent-hi disabled:opacity-50"
          >
            {state === "loading" ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            {state === "loading" ? "Checking..." : "Re-check"}
          </button>
        </div>
        {result?.truncated && (
          <p className="mt-2 text-[11.5px] text-amber-300/80">
            Only the first 60 pinned packages were checked in this pass.
          </p>
        )}
      </Card>

      {state === "error" && (
        <Card className="border-red-500/25 bg-red-500/[0.06] p-5">
          <div className="flex items-start gap-2 text-[13px] text-red-700 dark:text-red-300">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        </Card>
      )}

      {result && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <CountCard label="Critical" value={result.counts.critical} tone="red" />
            <CountCard label="High" value={result.counts.high} tone="red" />
            <CountCard label="Medium" value={result.counts.medium} tone="amber" />
            <CountCard label="Low" value={result.counts.low} tone="blue" />
          </div>

          {/* Vulnerabilities */}
          <Card className="p-5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-muted">
              <ShieldAlert size={14} className="text-accent" />
              Vulnerabilities
            </div>
            {result.findings.length ? (
              <div className="mt-3 space-y-2">
                {result.findings.map((f, i) => (
                  <div key={`${f.id}-${f.package}-${i}`} className="rounded-xl border border-line-200 bg-surface-100 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge>
                      <span className="font-mono text-[12px] text-heading">
                        {f.package}@{f.version}
                      </span>
                      <span className="font-mono text-[11px] text-muted">{f.id}</span>
                      {f.url && (
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-accent-hi hover:text-accent-hi"
                        >
                          Advisory
                          <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-heading">{f.summary}</p>
                    {f.aliases.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {f.aliases.map((a) => (
                          <span key={a} className="rounded bg-surface-200 px-1.5 py-0.5 font-mono text-[10.5px] text-muted">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[13px] text-muted">
                No advisories matched the pinned versions in this project.
              </p>
            )}
          </Card>

          {/* Outdated */}
          <Card className="p-5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-muted">
              <Package size={14} className="text-accent" />
              Outdated
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-faint">
              A newer version exists. This is a maintenance signal, not a security one — it is kept
              separate from the advisories above on purpose.
            </p>
            {result.outdated.length ? (
              <div className="mt-3 space-y-1.5">
                {result.outdated.slice(0, 40).map((o) => (
                  <div key={o.package} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-100 px-3 py-2">
                    <span className="font-mono text-[12px] text-heading">{o.package}</span>
                    <span className="font-mono text-[11.5px] text-muted">{o.current}</span>
                    <span className="text-faint">→</span>
                    <span className="font-mono text-[11.5px] text-emerald-300">{o.latest}</span>
                    {o.majorBehind && (
                      <span className="ml-auto rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                        major version behind
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[13px] text-muted">Everything pinned is on the latest release.</p>
            )}
          </Card>

          {/* Coverage, stated honestly */}
          <Card className="p-5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-muted">
              <ShieldCheck size={14} className="text-accent" />
              No advisory found ({result.clear.length})
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-faint">
              OSV.dev returned nothing for these versions. That means no known advisory — it is not a
              statement that the package is safe.
            </p>
            {result.clear.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {result.clear.slice(0, 60).map((name) => (
                  <span key={name} className="rounded bg-surface-200 px-2 py-0.5 font-mono text-[11px] text-muted">
                    {name}
                  </span>
                ))}
              </div>
            )}
          </Card>

          {/* A lookup that never came back is neither of the two answers above,
              so it gets its own section rather than being folded into "clear". */}
          {!!result.unchecked?.length && (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                <AlertTriangle size={14} />
                Could not check ({result.unchecked.length})
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-faint">
                OSV.dev did not answer for these packages, so we know nothing about them either way.
                Run the check again to retry.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {result.unchecked.slice(0, 60).map((name) => (
                  <span
                    key={name}
                    className="rounded bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-700 dark:text-amber-300"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </Card>
          )}

          <p className="text-[11.5px] leading-relaxed text-faint">{result.note}</p>
        </>
      )}
    </div>
  );
}

function CountCard({ label, value, tone }: { label: string; value: number; tone: "red" | "amber" | "blue" }) {
  const ring = {
    red: "border-red-500/25 bg-red-500/[0.06]",
    amber: "border-amber-500/25 bg-amber-500/[0.06]",
    blue: "border-sky-500/25 bg-sky-500/[0.06]",
  }[tone];
  return (
    <Card className={cn("p-4", value > 0 && ring)}>
      <div className="text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 text-[22px] font-bold text-heading">{value}</div>
    </Card>
  );
}

/**
 * Which OSV ecosystem a manifest belongs to.
 *
 * The scanner records the manifest filename, so this is a lookup rather than a
 * guess. Unknowns fall back to npm, which is by far the common case.
 */
function ecosystemFor(manifest: string): string {
  const m = (manifest || "").toLowerCase();
  if (m.includes("package.json")) return "npm";
  if (m.includes("requirements") || m.includes("pyproject") || m.includes("pipfile")) return "PyPI";
  if (m.includes("go.mod")) return "Go";
  if (m.includes("cargo.toml")) return "crates.io";
  if (m.includes("pom.xml") || m.includes("build.gradle")) return "Maven";
  if (m.includes("gemfile")) return "RubyGems";
  if (m.includes("composer.json")) return "Packagist";
  if (m.includes(".csproj") || m.includes("packages.config")) return "NuGet";
  return "npm";
}
