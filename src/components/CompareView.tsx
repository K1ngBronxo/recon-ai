// Compare mode: diff two analyses.

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Boxes,
  FileText,
  GitCompare,
  Minus,
  Package,
  Plus,
  ShieldAlert,
  Info,
} from "lucide-react";
import type { ProjectAnalysis } from "../lib/types";
import { fmtBytes, fmtCount } from "../lib/store";
import { Card, cn, EmptyState } from "./ui";

interface Diff<T> {
  added: T[];
  removed: T[];
  unchanged: number;
}

function diffSets(before: string[], after: string[]): Diff<string> {
  const b = new Set(before);
  const a = new Set(after);
  const added = [...a].filter((x) => !b.has(x)).sort();
  const removed = [...b].filter((x) => !a.has(x)).sort();
  return { added, removed, unchanged: [...a].filter((x) => b.has(x)).length };
}

function depKey(d: { name: string; version: string }): string {
  return `${d.name}@${d.version}`;
}

export function CompareView({
  analyses,
  current,
  onPickBase,
}: {
  analyses: ProjectAnalysis[];
  current: ProjectAnalysis;
  onPickBase?: (a: ProjectAnalysis) => void;
}) {
  const candidates = analyses.filter((x) => x.id !== current.id);
  const [baseId, setBaseId] = useState<string | null>(candidates[0]?.id ?? null);
  const base = candidates.find((x) => x.id === baseId) ?? null;

  const diff = useMemo(() => {
    if (!base) return null;

    const files = diffSets(
      base.flat.filter((f) => !f.isDir).map((f) => f.path),
      current.flat.filter((f) => !f.isDir).map((f) => f.path)
    );

    const deps = diffSets(base.deps.map(depKey), current.deps.map(depKey));

    const findingKey = (f: { category: string; message: string; file?: string }) =>
      `${f.category}::${f.message}::${f.file ?? ""}`;
    const security = diffSets(base.security.map(findingKey), current.security.map(findingKey));

    const langBefore = new Map(base.languages.map((l) => [l.name, l.files]));
    const langAfter = new Map(current.languages.map((l) => [l.name, l.files]));
    const allLangs = [...new Set([...langBefore.keys(), ...langAfter.keys()])].sort();
    const languages = allLangs
      .map((name) => ({
        name,
        before: langBefore.get(name) ?? 0,
        after: langAfter.get(name) ?? 0,
      }))
      .filter((l) => l.before !== l.after);

    return { files, deps, security, languages };
  }, [base, current]);

  if (!candidates.length) {
    return (
      <div className="max-w-[960px]">
        <Card className="p-6">
          <EmptyState
            icon={<GitCompare size={20} />}
            title="Nothing to compare against"
            body="Compare mode diffs two analyses. Analyze a second version of this project, or another commit, and it will show up here."
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-[960px] space-y-4">
      {/* Base picker */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <GitCompare size={15} className="text-muted" />
          <span className="text-[13px] text-muted">Comparing</span>
          <select
            value={baseId ?? ""}
            onChange={(e) => setBaseId(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-line-300 bg-surface-200 px-3 py-2 text-[13px] text-heading outline-none transition-colors focus:border-accent sm:flex-none"
          >
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ArrowRight size={14} className="shrink-0 text-faint" />
          <span className="min-w-0 truncate rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-[13px] font-medium text-accent">
            {current.name}
          </span>
          <button
            type="button"
            onClick={() => onPickBase?.(current)}
            disabled={!onPickBase}
            className="ml-auto text-xs font-medium text-muted transition-colors hover:text-heading disabled:opacity-40"
          >
            Use this as the base instead
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Left is before, right is after. Both sides are analyses already in your history, so this
          diff is computed locally and costs no AI calls.
        </p>
      </Card>

      {base && diff && (
        <>
          {/* Headline numbers */}
          <div className="grid gap-3 sm:grid-cols-4">
            <Delta label="Files" before={base.fileCount} after={current.fileCount} />
            <Delta label="Size" before={base.totalSize} after={current.totalSize} bytes />
            <Delta
              label="Dependencies"
              before={base.deps.length}
              after={current.deps.length}
              invert
            />
            <Delta
              label="Security findings"
              before={base.security.length}
              after={current.security.length}
              invert
            />
          </div>

          <DiffCard
            icon={<FileText size={14} />}
            title="Files"
            added={diff.files.added}
            removed={diff.files.removed}
            unchanged={diff.files.unchanged}
            emptyLabel="No file changes between these two analyses."
          />

          <DiffCard
            icon={<Package size={14} />}
            title="Dependencies"
            added={diff.deps.added}
            removed={diff.deps.removed}
            unchanged={diff.deps.unchanged}
            emptyLabel="No dependency changes."
          />

          {diff.languages.length > 0 && (
            <Card className="p-5">
              <Head icon={<Boxes size={14} />} title="Language mix" />
              <div className="mt-3 space-y-2">
                {diff.languages.map((l) => (
                  <div key={l.name} className="flex items-center gap-3 text-[13px]">
                    <span className="w-32 shrink-0 truncate text-heading">{l.name}</span>
                    <span className="w-12 shrink-0 text-right tabular-nums text-muted">{l.before}</span>
                    <ArrowRight size={12} className="shrink-0 text-faint" />
                    <span className="w-12 shrink-0 tabular-nums text-heading">{l.after}</span>
                    <span
                      className="tabular-nums text-xs font-medium"
                      style={{ color: l.after > l.before ? "var(--accent)" : "var(--warm-text)" }}
                    >
                      {l.after > l.before ? "+" : ""}
                      {l.after - l.before}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <DiffCard
            icon={<ShieldAlert size={14} />}
            title="Security findings"
            added={diff.security.added}
            removed={diff.security.removed}
            unchanged={diff.security.unchanged}
            emptyLabel="No change in findings."
            highlightAdded
          />

          <div className="flex items-start gap-2 rounded-xl border border-line-200 bg-surface-200 px-4 py-3 text-xs leading-relaxed text-muted">
            <Info size={14} className="mt-0.5 shrink-0 text-muted" />
            <span>
              A finding appearing here means it is new in this version — not that it was introduced
              by it. A dependency that vanished may have been renamed rather than removed.
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Head({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-heading">
      <span className="text-muted">{icon}</span>
      {title}
    </div>
  );
}

function Delta({
  label,
  before,
  after,
  bytes,
  invert,
}: {
  label: string;
  before: number;
  after: number;
  bytes?: boolean;
  invert?: boolean;
}) {
  const delta = after - before;
  const bad = invert ? delta > 0 : false;
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-xl font-semibold tabular-nums text-heading">
          {bytes ? fmtBytes(after) : fmtCount(after)}
        </span>
        {delta !== 0 && (
          <span
            className="text-xs font-medium tabular-nums"
            style={{
              color: bad ? "var(--warm-text)" : "var(--text-muted)",
            }}
          >
            {delta > 0 ? "+" : ""}
            {delta}
          </span>
        )}
      </div>
      <div className="mt-1 text-xs tabular-nums text-faint">
        Was {bytes ? fmtBytes(before) : fmtCount(before)}
      </div>
    </Card>
  );
}

function DiffCard({
  icon,
  title,
  added,
  removed,
  unchanged,
  emptyLabel,
  highlightAdded,
}: {
  icon: React.ReactNode;
  title: string;
  added: string[];
  removed: string[];
  unchanged: number;
  emptyLabel: string;
  highlightAdded?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const cap = 25;
  const hasChanges = added.length > 0 || removed.length > 0;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Head icon={icon} title={title} />
        <div className="flex items-center gap-3 text-xs font-medium">
          <span className="inline-flex items-center gap-1 text-accent">
            <Plus size={12} />
            {added.length} added
          </span>
          <span className="inline-flex items-center gap-1" style={{ color: "var(--warm-text)" }}>
            <Minus size={12} />
            {removed.length} removed
          </span>
          <span className="font-normal text-muted">{unchanged} unchanged</span>
        </div>
      </div>

      {!hasChanges ? (
        <p className="mt-3 text-[13px] text-muted">{emptyLabel}</p>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Column
            label="Added"
            tone="add"
            items={showAll ? added : added.slice(0, cap)}
            total={added.length}
            highlight={highlightAdded}
          />
          <Column
            label="Removed"
            tone="remove"
            items={showAll ? removed : removed.slice(0, cap)}
            total={removed.length}
          />
        </div>
      )}

      {hasChanges && (added.length > cap || removed.length > cap) && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-3 text-xs font-medium text-accent underline-offset-2 hover:underline"
        >
          {showAll ? "Show less" : `Show all ${added.length + removed.length} changes`}
        </button>
      )}
    </Card>
  );
}

function Column({
  label,
  tone,
  items,
  total,
  highlight,
}: {
  label: string;
  tone: "add" | "remove";
  items: string[];
  total: number;
  highlight?: boolean;
}) {
  return (
    <div>
      <div className="mb-2 text-xs font-medium text-muted">
        {label} ({total})
      </div>
      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-200 px-3 py-2 text-xs text-muted">
          Nothing {label.toLowerCase()}
        </div>
      ) : (
        <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
          {items.map((item) => (
            <li
              key={item}
              style={
                tone === "add"
                  ? highlight
                    ? { background: "var(--rose-soft)", color: "var(--rose-text)" }
                    : { background: "var(--accent-soft)", color: "var(--accent)" }
                  : undefined
              }
              className={cn(
                "truncate rounded-lg px-2.5 py-1.5 font-mono text-xs font-medium",
                tone !== "add" && "bg-surface-200 text-muted line-through"
              )}
              title={item}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
