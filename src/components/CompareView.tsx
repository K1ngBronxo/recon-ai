// Compare mode: diff two analyses.
//
// Answers "what changed between these two versions?" across the four things
// that actually move between releases: the file inventory, the language mix,
// dependencies, and security findings.
//
// The diff is computed here from two `ProjectAnalysis` objects already in
// history, so it costs nothing and works offline — no server endpoint involved.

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
  Sparkles,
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
  /** Every analysis in history, newest first. */
  analyses: ProjectAnalysis[];
  /** The analysis currently open, which is the "after" side. */
  current: ProjectAnalysis;
  /** Switch the workspace to this analysis, so it becomes the "after" side. */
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

    // Findings have no stable id, so compare on a composite of what makes a
    // finding a finding. Message text is included because a moved line is a
    // different thing to look at.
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
      <EmptyState
        icon={<GitCompare size={22} />}
        title="Nothing to compare against"
        body="Compare mode diffs two analyses. Analyse a second version of this project, or another commit, and it will show up here."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Base picker */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <GitCompare size={15} className="text-accent" />
          <span className="text-[12.5px] text-muted">Comparing</span>
          <select
            value={baseId ?? ""}
            onChange={(e) => setBaseId(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-line-300 bg-ink-850 px-3 py-2 text-[13px] text-heading outline-none transition focus:border-gold-500/50 sm:flex-none"
          >
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ArrowRight size={14} className="shrink-0 text-faint" />
          <span className="min-w-0 truncate rounded-lg border border-line-300 bg-gold-500/[0.06] px-3 py-2 text-[13px] text-accent-hi">
            {current.name}
          </span>
          <button
            onClick={() => onPickBase?.(current)}
            disabled={!onPickBase}
            className="ml-auto text-[12px] text-muted hover:text-accent-hi disabled:opacity-40"
          >
            Use this as the base instead
          </button>
        </div>
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-faint">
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

          {/* Files */}
          <DiffCard
            icon={<FileText size={14} />}
            title="Files"
            added={diff.files.added}
            removed={diff.files.removed}
            unchanged={diff.files.unchanged}
            emptyLabel="No file changes between these two analyses."
          />

          {/* Dependencies */}
          <DiffCard
            icon={<Package size={14} />}
            title="Dependencies"
            added={diff.deps.added}
            removed={diff.deps.removed}
            unchanged={diff.deps.unchanged}
            emptyLabel="No dependency changes."
          />

          {/* Languages */}
          {diff.languages.length > 0 && (
            <Card className="p-5">
              <Head icon={<Boxes size={14} />} title="Language mix" />
              <div className="mt-3 space-y-2">
                {diff.languages.map((l) => (
                  <div key={l.name} className="flex items-center gap-3">
                    <span className="w-32 shrink-0 truncate text-[13px] text-heading">{l.name}</span>
                    <span className="w-12 shrink-0 text-right font-mono text-[12px] text-muted">{l.before}</span>
                    <ArrowRight size={12} className="shrink-0 text-faint" />
                    <span className="w-12 shrink-0 font-mono text-[12px] text-heading">{l.after}</span>
                    <span
                      className={cn(
                        "font-mono text-[12px]",
                        l.after > l.before ? "text-emerald-400" : "text-amber-400"
                      )}
                    >
                      {l.after > l.before ? "+" : ""}
                      {l.after - l.before}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Security */}
          <DiffCard
            icon={<ShieldAlert size={14} />}
            title="Security findings"
            added={diff.security.added}
            removed={diff.security.removed}
            unchanged={diff.security.unchanged}
            emptyLabel="No change in findings."
            highlightAdded
          />

          <div className="flex items-start gap-2 rounded-xl border border-line-300 bg-gold-500/[0.04] px-4 py-3 text-[11.5px] leading-relaxed text-accent-hi/80">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-accent" />
            <span>
              A finding appearing here means it is new in this version  -" not that it was introduced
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
    <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-muted">
      <span className="text-accent">{icon}</span>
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
  /** For "less is better" metrics, so the colour reads correctly. */
  invert?: boolean;
}) {
  const delta = after - before;
  const good = invert ? delta < 0 : delta > 0;
  const bad = invert ? delta > 0 : delta < 0;
  return (
    <Card className="p-4">
      <div className="text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-[20px] font-bold text-heading">
          {bytes ? fmtBytes(after) : fmtCount(after)}
        </span>
        {delta !== 0 && (
          <span
            className={cn("font-mono text-[12px]", good ? "text-emerald-400" : bad ? "text-amber-400" : "text-muted")}
          >
            {delta > 0 ? "+" : ""}
            {delta}
          </span>
        )}
      </div>
      <div className="mt-0.5 text-[11px] text-faint">
        was {bytes ? fmtBytes(before) : fmtCount(before)}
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
        <div className="flex items-center gap-3 text-[11.5px]">
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <Plus size={11} />
            {added.length} added
          </span>
          <span className="inline-flex items-center gap-1 text-amber-400">
            <Minus size={11} />
            {removed.length} removed
          </span>
          <span className="text-faint">{unchanged} unchanged</span>
        </div>
      </div>

      {!hasChanges ? (
        <p className="mt-3 text-[13px] text-muted">{emptyLabel}</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
          onClick={() => setShowAll((v) => !v)}
          className="mt-3 text-[12px] text-accent-hi hover:text-accent-hi"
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
      <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
        {label} ({total})
      </div>
      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-200 px-3 py-2.5 text-[12px] text-faint">
          Nothing {label.toLowerCase()}
        </div>
      ) : (
        <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
          {items.map((item) => (
            <li
              key={item}
              className={cn(
                "truncate rounded-md px-2.5 py-1.5 font-mono text-[11.5px]",
                tone === "add"
                  ? highlight
                    ? "bg-rose-500/10 text-rose-200"
                    : "bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300"
                  : "bg-surface-200 text-muted line-through decoration-zinc-700"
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
