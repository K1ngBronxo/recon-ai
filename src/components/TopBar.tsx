import { useState } from "react";
import {
  ArrowLeft,
  Download,
  FileJson,
  FileText,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Settings as SettingsIcon,
  Share2,
  Sun,
} from "lucide-react";
import type { Progress } from "../lib/types";
import { Btn, ProgressBar, cn } from "./ui";
import { ReconMark } from "./ReconMark";
import { useTheme } from "./theme";

function LogoMark() {
  return (
    <div className="h-8 w-8 overflow-hidden rounded-lg border border-line-200 bg-surface-200 p-0.5">
      <ReconMark className="h-full w-full" />
    </div>
  );
}

export function TopBar({
  progress,
  hasProject,
  chatOpen,
  onNew,
  onExport,
  onSettings,
  onBack,
  onToggleNav,
  onToggleChat,
  onShare,
}: {
  progress: Progress | null;
  hasProject: boolean;
  chatOpen: boolean;
  onNew: () => void;
  onExport: (kind: "md" | "json" | "pdf") => void;
  onSettings: () => void;
  onBack?: () => void;
  /** Opens the sidebar drawer on narrow screens (<768px). */
  onToggleNav: () => void;
  /** Opens and closes the right assistant panel. */
  onToggleChat: () => void;
  /** Opens the share-report dialog. */
  onShare: () => void;
}) {
  const [exportOpen, setExportOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const isDark = theme === "dark";

  const iconBtn =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line-200 bg-card text-muted transition-colors hover:border-line-400 hover:bg-surface-200 hover:text-heading";

  return (
    <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line-200 bg-card px-3 sm:gap-3 sm:px-4">
      <button
        type="button"
        onClick={onToggleNav}
        aria-label="Toggle project navigation"
        className={`${iconBtn} md:hidden`}
      >
        <Menu size={16} />
      </button>

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          title="Back to home"
          aria-label="Back to home"
          className={iconBtn}
        >
          <ArrowLeft size={16} />
        </button>
      )}

      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        <LogoMark />
        <span className="hidden text-[15px] font-semibold tracking-tight text-heading sm:inline">
          RECON AI
        </span>
      </div>

      {progress ? (
        <>
          <div className="ml-2 hidden min-w-0 flex-1 sm:ml-4 sm:block">
            <ProgressBar pct={progress.pct} label={progress.label} />
          </div>
          <div className="ml-1 min-w-0 flex-1 sm:hidden">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-300">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${Math.max(4, Math.min(100, progress.pct))}%` }}
              />
            </div>
          </div>
        </>
      ) : (
        <div className="min-w-0 flex-1" />
      )}

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <Btn
          variant="primary"
          size="sm"
          icon={<Plus size={14} />}
          onClick={onNew}
          className="h-9 px-3 text-[13px]"
        >
          <span className="hidden sm:inline">New analysis</span>
          <span className="sr-only sm:hidden">New analysis</span>
        </Btn>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          aria-pressed={isDark}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          className={iconBtn}
        >
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        {hasProject && (
          <button
            type="button"
            onClick={onShare}
            title="Share a read-only link to this report"
            aria-label="Share a read-only link to this report"
            className={iconBtn}
          >
            <Share2 size={15} />
          </button>
        )}

        {hasProject && (
          <div className="relative">
            <Btn
              size="sm"
              icon={<Download size={14} />}
              onClick={() => setExportOpen((v) => !v)}
              className="h-9 px-2.5 sm:px-3"
              aria-label="Export report"
            >
              <span className="hidden sm:inline">Export</span>
            </Btn>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 top-full z-20 mt-2 w-48 overflow-hidden rounded-xl border border-line-200 bg-card p-1 shadow-lift-hover">
                  {[
                    { k: "md" as const, label: "Markdown report", icon: <FileText size={14} className="text-muted" /> },
                    { k: "json" as const, label: "JSON export", icon: <FileJson size={14} className="text-muted" /> },
                    { k: "pdf" as const, label: "Print or PDF", icon: <Download size={14} className="text-muted" /> },
                  ].map((e) => (
                    <button
                      type="button"
                      key={e.k}
                      onClick={() => {
                        setExportOpen(false);
                        onExport(e.k);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-heading transition-colors hover:bg-surface-200"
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
          type="button"
          onClick={onSettings}
          className={iconBtn}
          title="Settings"
          aria-label="Settings"
        >
          <SettingsIcon size={15} />
        </button>

        {hasProject && (
          <button
            type="button"
            onClick={onToggleChat}
            aria-label="Toggle project assistant"
            aria-pressed={chatOpen}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
              chatOpen
                ? "border-accent-border bg-accent-soft text-accent"
                : "border-line-200 bg-card text-heading hover:border-line-400 hover:bg-surface-200"
            )}
          >
            <MessageSquare size={15} />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
        )}
      </div>
    </header>
  );
}
