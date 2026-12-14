// CVE and outdated-dependency panel.

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { ProjectAnalysis } from "../lib/types";
import { Badge, Btn, Card, EmptyState } from "./ui";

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
      <div className="max-w-[960px]">
        <Card className="p-6">
          <EmptyState
            icon={<Package size={20} />}
            title="No checkable versions"
            body="Vulnerability data is matched against exact versions. This project's manifests use ranges, or no dependencies were parsed, so there is nothing to look up yet."
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-[960px] space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-heading">
            <ShieldCheck size={15} className="text-muted" />
            {state === "loading"
              ? `Checking ${checkable.length} package${checkable.length === 1 ? "" : "s"} against OSV.dev…`
              : result
                ? `Checked ${result.checked} package${result.checked === 1 ? "" : "s"}`
                : "Dependency vulnerability check"}
          </div>
          <Btn
            size="sm"
            onClick={() => void run()}
            disabled={state === "loading"}
            icon={state === "loading" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          >
            {state === "loading" ? "Checking…" : "Re-check"}
          </Btn>
        </div>
        {result?.truncated && (
          <p className="mt-2 text-xs font-medium" style={{ color: "var(--warm-text)" }}>
            Only the first 60 pinned packages were checked in this pass.
          </p>
        )}
      </Card>

      {state === "error" && (
        <Card
          className="p-4"
          style={{ borderColor: "var(--rose-border)", background: "var(--rose-soft)" }}
        >
          <div className="flex items-start gap-2 text-[13px] font-medium" style={{ color: "var(--rose-text)" }}>
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        </Card>
      )}

      {result && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <CountCard label="Critical" value={result.counts.critical} tone="red" />
            <CountCard label="High" value={result.counts.high} tone="red" />
            <CountCard label="Medium" value={result.counts.medium} tone="amber" />
            <CountCard label="Low" value={result.counts.low} tone="blue" />
          </div>

          <Card className="p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-heading">
              <ShieldAlert size={14} className="text-muted" />
              Vulnerabilities
            </div>
            {result.findings.length ? (
              <div className="mt-3 space-y-2">
                {result.findings.map((f, i) => (
                  <div
                    key={`${f.id}-${f.package}-${i}`}
                    className="rounded-xl border border-line-200 bg-surface-200 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={SEV_TONE[f.severity]}>{f.severity}</Badge>
                      <span className="font-mono text-xs font-medium text-heading">
                        {f.package}@{f.version}
                      </span>
                      <span className="font-mono text-xs text-muted">{f.id}</span>
                      {f.url && (
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-accent underline-offset-2 hover:underline"
                        >
                          Advisory
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <p className="mt-2 text-[13px] leading-relaxed text-heading">{f.summary}</p>
                    {f.aliases.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {f.aliases.map((a) => (
                          <span
                            key={a}
                            className="rounded-lg border border-line-200 bg-card px-2 py-0.5 font-mono text-xs text-muted"
                          >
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

          <Card className="p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-heading">
              <Package size={14} className="text-muted" />
              Outdated
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              A newer version exists. This is a maintenance signal, not a security one — it is kept
              separate from the advisories above on purpose.
            </p>
            {result.outdated.length ? (
              <div className="mt-3 space-y-2">
                {result.outdated.slice(0, 40).map((o) => (
                  <div
                    key={o.package}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-line-100 bg-surface-200 px-3 py-2"
                  >
                    <span className="font-mono text-xs font-medium text-heading">{o.package}</span>
                    <span className="font-mono text-xs text-muted">{o.current}</span>
                    <span className="text-xs text-faint">to</span>
                    <span className="font-mono text-xs font-medium text-accent">{o.latest}</span>
                    {o.majorBehind && (
                      <span
                        className="ml-auto rounded-lg border px-2 py-0.5 text-xs font-medium"
                        style={{
                          borderColor: "var(--warm-border)",
                          background: "var(--warm-soft)",
                          color: "var(--warm-text)",
                        }}
                      >
                        Major version behind
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[13px] text-muted">Everything pinned is on the latest release.</p>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-heading">
              <ShieldCheck size={14} className="text-muted" />
              No advisory found ({result.clear.length})
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              OSV.dev returned nothing for these versions. That means no known advisory — it is not a
              statement that the package is safe.
            </p>
            {result.clear.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {result.clear.slice(0, 60).map((name) => (
                  <span
                    key={name}
                    className="rounded-lg border border-line-200 bg-surface-200 px-2 py-0.5 font-mono text-xs text-muted"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </Card>

          {!!result.unchecked?.length && (
            <Card className="p-5">
              <div
                className="flex items-center gap-2 text-sm font-semibold"
                style={{ color: "var(--warm-text)" }}
              >
                <AlertTriangle size={14} />
                Could not check ({result.unchecked.length})
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                OSV.dev did not answer for these packages, so we know nothing about them either way.
                Run the check again to retry.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {result.unchecked.slice(0, 60).map((name) => (
                  <span
                    key={name}
                    className="rounded-lg px-2 py-0.5 font-mono text-xs font-medium"
                    style={{ background: "var(--warm-soft)", color: "var(--warm-text)" }}
                  >
                    {name}
                  </span>
                ))}
              </div>
            </Card>
          )}

          <p className="text-xs leading-relaxed text-muted">{result.note}</p>
        </>
      )}
    </div>
  );
}

function CountCard({ label, value, tone }: { label: string; value: number; tone: "red" | "amber" | "blue" }) {
  const accent =
    tone === "red"
      ? { soft: "var(--rose-soft)", border: "var(--rose-border)", text: "var(--rose-text)" }
      : tone === "amber"
        ? { soft: "var(--amber-soft)", border: "var(--amber-border)", text: "var(--amber-text)" }
        : { soft: "var(--accent-soft)", border: "var(--accent-border)", text: "var(--accent)" };

  return (
    <Card
      className="p-4"
      style={value > 0 ? { borderColor: accent.border, background: accent.soft } : undefined}
    >
      <div className="text-xs font-medium text-muted">{label}</div>
      <div
        className="mt-1 text-2xl font-semibold tabular-nums text-heading"
        style={value > 0 ? { color: accent.text } : undefined}
      >
        {value}
      </div>
    </Card>
  );
}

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
