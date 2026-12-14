import { useState } from "react";
import {
  ArrowLeft,
  Download,
  FileJson,
  FileText,
  Menu,
  MessageSquare,
  Plus,
  Settings as SettingsIcon,
  Share2,
} from "lucide-react";
import type { Progress } from "../lib/types";
import { Btn, cn, ProgressBar } from "./ui";
import { ReconMark } from "./ReconMark";

function LogoMark() {
  return (
    <div className="h-9 w-9 overflow-hidden rounded-xl sm:h-10 sm:w-10">
      <ReconMark className="h-full w-full" />
    </div>
  );
}

export function TopBar({
  progress,
  hasProject,
  onNew,
  onImport,
  onExport,
  onSettings,
  onBack,
  onToggleNav,
  onToggleChat,
  onShare,
}: {
  progress: Progress | null;
  hasProject: boolean;
  onNew: () => void;
  onImport: () => void;
  onExport: (kind: "md" | "json" | "pdf") => void;
  onSettings: () => void;
  onBack?: () => void;
  /** Opens the sidebar drawer; only rendered below the `lg` breakpoint. */
  onToggleNav: () => void;
  /** Opens the assistant drawer; only rendered below `lg` and only with a project. */
  onToggleChat: () => void;
  /** Opens the share-report dialog. */
  onShare: () => void;
}) {
  const [exportOpen, setExportOpen] = useState(false);

  return (
    <header className="z-30 flex h-16 shrink-0 items-center gap-2 border-b border-line-200 bg-ink-900/90 px-3 backdrop-blur-md sm:gap-4 sm:px-5">
      {/* The sidebar is a drawer below `lg`, so it needs an opener here. */}
      <button
        onClick={onToggleNav}
        aria-label="Toggle project navigation"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line-300 bg-surface-200 text-muted transition-all hover:border-gold-500/30 hover:bg-gold-500/10 hover:text-accent lg:hidden sm:h-10 sm:w-10"
      >
        <Menu size={16} />
      </button>
      {onBack && (
        <button
          onClick={onBack}
          title="Back to home"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line-300 bg-surface-200 text-muted transition-all hover:border-gold-500/30 hover:bg-gold-500/10 hover:text-accent sm:h-10 sm:w-10"
        >
          <ArrowLeft size={16} />
        </button>
      )}
      <div className="flex shrink-0 items-center gap-3">
        <LogoMark />
        <div className="hidden leading-tight sm:block">
          <div className="text-[16px] font-bold tracking-wide text-heading">
            RECON <span className="text-accent">AI</span>
          </div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted">
            Project intelligence
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:ml-6">
        <Btn variant="primary" icon={<Plus size={15} />} onClick={onNew}>
          <span className="hidden sm:inline">New Analysis</span>
          <span className="sm:hidden">New</span>
        </Btn>
        {/* Hidden on the narrowest screens: "New" already opens the same dialog. */}
        <span className="hidden sm:inline-flex">
          <Btn icon={<Plus size={15} />} onClick={onImport}>
            Import
          </Btn>
        </span>
      </div>

      {progress && (
        <div className="ml-2 hidden min-w-0 flex-1 sm:block sm:ml-6">
          <ProgressBar pct={progress.pct} label={progress.label} />
        </div>
      )}
      {/* On the narrowest screens the toolbar's controls do not fit, so the
          progress readout is suppressed rather than pushing the right-hand
          group past the viewport edge. */}
      {progress && (
        <div className="ml-2 min-w-0 flex-1 sm:hidden">
          <div className="h-1 w-full overflow-hidden rounded-full bg-ink-950">
            <div
              className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-400 transition-all"
              style={{ width: `${Math.max(0, Math.min(100, progress.pct))}%` }}
            />
          </div>
        </div>
      )}
      {!progress && hasProject && <div className="ml-2 flex-1 sm:ml-6" />}

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        {hasProject && (
          <button
            onClick={onShare}
            title="Share a read-only link to this report"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-line-200 bg-surface-200 text-muted transition-all hover:border-gold-500/30 hover:bg-gold-500/10 hover:text-accent sm:h-10 sm:w-10"
          >
            <Share2 size={16} />
          </button>
        )}
        {hasProject && (
          <div className="relative">
            <Btn icon={<Download size={15} />} onClick={() => setExportOpen((v) => !v)}>
              <span className="hidden sm:inline">Export</span>
            </Btn>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 top-full z-20 mt-2 w-48 overflow-hidden rounded-xl border border-line-300 bg-ink-800 p-1.5 shadow-card">
                  {[
                    { k: "md" as const, label: "Markdown report", icon: <FileText size={14} /> },
                    { k: "json" as const, label: "JSON export", icon: <FileJson size={14} /> },
                    { k: "pdf" as const, label: "Print / PDF", icon: <Download size={14} /> },
                  ].map((e) => (
                    <button
                      key={e.k}
                      onClick={() => {
                        setExportOpen(false);
                        onExport(e.k);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] text-heading transition-colors hover:bg-gold-500/10 hover:text-accent-hi"
                    >
                      {e.icon}
                      {e.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <button
          onClick={onSettings}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-line-200 bg-surface-200 text-muted transition-all hover:border-gold-500/30 hover:bg-gold-500/10 hover:text-accent sm:h-10 sm:w-10"
          title="Settings"
        >
          <SettingsIcon size={16} />
        </button>
        {/* The assistant is a drawer below `lg` too, so it needs an opener. */}
        {hasProject && (
          <button
            onClick={onToggleChat}
            aria-label="Toggle project assistant"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-line-200 bg-surface-200 text-muted transition-all hover:border-gold-500/30 hover:bg-gold-500/10 hover:text-accent sm:h-10 sm:w-10 lg:hidden"
          >
            <MessageSquare size={16} />
          </button>
        )}
      </div>
    </header>
  );
}
