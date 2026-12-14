import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  FileArchive,
  FolderOpen,
  Code2,
  Cpu,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import type { Provider } from "../lib/providers";
import type { Progress } from "../lib/types";
import {
  githubProvider,
  pickFolderBrowser,
  providerFromDrop,
  providerFromFile,
} from "../lib/providers";
import { RETENTION_ANSWER } from "../lib/copy";
import { Btn, cn } from "./ui";

export function ImportDialog({
  open,
  progress,
  onClose,
  onImport,
}: {
  open: boolean;
  /** Live scan progress — null when idle. The bar renders inside this dialog
   *  because the modal covers the TopBar's own progress readout. */
  progress: Progress | null;
  onClose: () => void;
  onImport: (p: Provider | Promise<Provider>) => Promise<void>;
}) {
  const [ghUrl, setGhUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  /** True while the provider promise itself is pending — e.g. the GitHub
   *  tree download, which used to look like a dead button. */
  const [fetching, setFetching] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const busy = fetching || progress !== null;

  const run = async (p: Provider | null | Promise<Provider | null>) => {
    setFetching(true);
    try {
      const resolved = await p;
      if (!resolved || progress) return;
      setErr(null);
      try {
        await onImport(resolved);
        onClose();
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  };

  const browseFolder = async () => {
    const p = await pickFolderBrowser();
    if (p) return run(p);
    setErr(
      "This browser does not expose the folder picker. Use Chrome or Edge, or drop a ZIP instead."
    );
  };

  const browseFile = async () => {
    fileRef.current?.click();
  };

  const onFileChosen = async (f: File | null) => {
    if (!f) return;
    try {
      await run(providerFromFile(f));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const item = e.dataTransfer.items?.[0];
    if (!item) return;
    try {
      await run(providerFromDrop(item));
    } catch (err) {
      setErr(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/70 p-6 backdrop-blur-sm">
      <div className="w-full max-w-2xl animate-fadeUp rounded-2xl border border-line-300 bg-ink-850 shadow-card">
        <div className="flex items-center justify-between border-b border-line-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-heading">New analysis</h2>
            <p className="text-xs text-muted">Static inspection only — no protections are bypassed.</p>
          </div>
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-300 hover:text-heading"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
          {/* Drag & drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-7 text-center transition-all",
              dragOver
                ? "border-gold-400 bg-gold-500/10"
                : "border-line-300 bg-surface-100 hover:border-gold-500/40"
            )}
          >
            <Upload size={22} className="text-accent" />
            <div className="text-sm font-medium text-heading">
              Drop a folder, ZIP, APK or EXE anywhere
            </div>
            <div className="text-xs text-muted">
              Folders and archives are unpacked and scanned in your browser
            </div>
          </div>

          {/* Source cards */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={browseFolder}
              disabled={busy}
              className="group flex items-center gap-3 rounded-xl border border-line-300 bg-surface-200 p-4 text-left transition hover:border-gold-500/40 hover:bg-gold-500/5 disabled:opacity-50"
            >
              <div className="rounded-lg bg-gold-500/15 p-2 text-accent">
                <FolderOpen size={18} />
              </div>
              <div>
                <div className="text-sm font-medium text-heading">Local folder</div>
                <div className="text-[11px] text-muted">Stays on your device</div>
              </div>
            </button>

            <button
              onClick={browseFile}
              disabled={busy}
              className="group flex items-center gap-3 rounded-xl border border-line-300 bg-surface-200 p-4 text-left transition hover:border-gold-500/40 hover:bg-gold-500/5 disabled:opacity-50"
            >
              <div className="rounded-lg bg-gold-500/15 p-2 text-accent">
                <FileArchive size={18} />
              </div>
              <div>
                <div className="text-sm font-medium text-heading">ZIP / APK / EXE</div>
                <div className="text-[11px] text-muted">Archive or binary file</div>
              </div>
            </button>
          </div>

          {/* GitHub */}
          <div className="rounded-xl border border-line-300 bg-surface-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-heading">
              <Code2 size={15} className="text-accent" />
              GitHub repository
            </div>
            <div className="flex gap-2">
              <input
                value={ghUrl}
                onChange={(e) => setGhUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !busy && ghUrl.trim() && run(githubProvider(ghUrl))}
                placeholder="owner/repo or https://github.com/owner/repo"
                disabled={busy}
                className="min-w-0 flex-1 rounded-xl border border-line-300 bg-ink-800 px-3 py-2 text-[13px] text-heading placeholder-zinc-600 outline-none transition focus:border-gold-500/50"
              />
              <Btn
                variant="primary"
                disabled={!ghUrl.trim() || busy}
                onClick={() => run(githubProvider(ghUrl))}
              >
                {fetching && !progress ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Fetching…
                  </>
                ) : (
                  "Fetch"
                )}
              </Btn>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-faint">
              <ShieldCheck size={12} />
              Public repositories only — fetched straight to your browser (60 requests/hour anonymous).
            </div>
          </div>

          {err && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-[13px] text-red-700 dark:text-red-300">
              {err}
            </div>
          )}

          {/* The gap before the scan reports anything is the GitHub round trip,
              which for a large repo is not instant. An indeterminate bar says
              "working" without inventing a percentage. */}
          {fetching && !progress && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[12.5px] text-zinc-300">
                <Loader2 size={14} className="animate-spin text-accent" />
                Contacting GitHub — reading the repository tree…
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-300">
                <div className="h-full w-1/3 animate-indeterminate rounded-full bg-gradient-to-r from-gold-600 via-gold-400 to-gold-500" />
              </div>
            </div>
          )}

          {progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="flex items-center gap-2 text-heading">
                  <Loader2 size={14} className="animate-spin text-accent" />
                  {progress.label || "Analyzing in your browser…"}
                </span>
                <span className="font-mono text-[12px] text-accent-hi">{Math.round(progress.pct)}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-300">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-gold-600 via-gold-400 to-gold-500 transition-all duration-300"
                  style={{ width: `${Math.max(2, Math.min(100, progress.pct))}%` }}
                />
              </div>
            </div>
          )}

          {/* Honest data-handling note */}
          <div className="rounded-xl border border-line-100 bg-surface-100 px-4 py-3 text-[11px] leading-relaxed text-muted">
            <div className="flex items-start gap-2">
              <Cpu size={14} className="mt-0.5 shrink-0 text-accent/70" />
              <span>
                <span className="text-heading">Source code:</span> unpacked, scanned and ranked in
                your browser. We never receive it — the AI report is built from a compact digest and
                a shortlist of key files, not your repository.
              </span>
            </div>
            <div className="mt-2 flex items-start gap-2">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent/70" />
              <span>
                <span className="text-heading">APK / EXE:</span> unpacked and inspected in your
                browser too. {RETENTION_ANSWER} The AI report gets the manifest or header summary,
                not the binary.{" "}
                <Link to="/privacy" className="text-accent-hi hover:text-accent-hi">
                  Full details →
                </Link>
              </span>
            </div>
          </div>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".zip,.apk,.aab,.exe,.dll,.msi"
        className="hidden"
        onChange={(e) => {
          onFileChosen(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
    </div>
  );
}
