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
  progress: Progress | null;
  onClose: () => void;
  onImport: (p: Provider | Promise<Provider>) => Promise<void>;
}) {
  const [ghUrl, setGhUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl animate-fadeUp rounded-xl border border-line-200 bg-card shadow-lift-hover">
        <div className="flex items-center justify-between border-b border-line-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-heading">New analysis</h2>
            <p className="text-xs text-muted">Static inspection only — no protections are bypassed.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close import dialog"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-200 hover:text-heading"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
          {/* Drag and drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-6 text-center transition-colors",
              dragOver
                ? "border-accent bg-accent-soft"
                : "border-line-300 bg-surface-200 hover:border-line-400"
            )}
          >
            <Upload size={20} className="text-muted" />
            <div className="text-sm font-medium text-heading">
              Drop a folder, ZIP, APK, or EXE anywhere
            </div>
            <div className="text-xs text-muted">
              Folders and archives are unpacked and scanned in your browser
            </div>
          </div>

          {/* Local source pickers */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={browseFolder}
              disabled={busy}
              className="flex items-center gap-3 rounded-xl border border-line-200 bg-surface-200 p-4 text-left transition-colors hover:border-line-400 disabled:opacity-50"
            >
              <div className="rounded-lg border border-line-200 bg-card p-2 text-muted">
                <FolderOpen size={18} />
              </div>
              <div>
                <div className="text-sm font-semibold text-heading">Local folder</div>
                <div className="text-xs text-muted">Stays on your device</div>
              </div>
            </button>

            <button
              type="button"
              onClick={browseFile}
              disabled={busy}
              className="flex items-center gap-3 rounded-xl border border-line-200 bg-surface-200 p-4 text-left transition-colors hover:border-line-400 disabled:opacity-50"
            >
              <div className="rounded-lg border border-line-200 bg-card p-2 text-muted">
                <FileArchive size={18} />
              </div>
              <div>
                <div className="text-sm font-semibold text-heading">ZIP, APK, or EXE</div>
                <div className="text-xs text-muted">Archive or binary file</div>
              </div>
            </button>
          </div>

          {/* GitHub */}
          <div className="rounded-xl border border-line-200 bg-surface-200 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-heading">
              <Code2 size={15} className="text-muted" />
              GitHub repository
            </div>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <input
                value={ghUrl}
                onChange={(e) => setGhUrl(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && !busy && ghUrl.trim() && run(githubProvider(ghUrl))
                }
                placeholder="owner/repo or https://github.com/owner/repo"
                disabled={busy}
                className="min-w-0 flex-1 rounded-lg border border-line-300 bg-card px-3 py-2 font-mono text-[13px] text-heading placeholder:font-sans placeholder:text-faint outline-none transition-colors focus:border-accent"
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
            <div className="mt-2 flex items-center gap-1.5 text-xs text-muted">
              <ShieldCheck size={13} className="shrink-0 text-muted" />
              Public repositories only — fetched straight to your browser (60 requests/hour anonymous).
            </div>
          </div>

          {err && (
            <div
              className="rounded-xl border px-4 py-3 text-[13px] font-medium"
              style={{
                borderColor: "var(--rose-border)",
                background: "var(--rose-soft)",
                color: "var(--rose-text)",
              }}
            >
              {err}
            </div>
          )}

          {fetching && !progress && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-heading">
                <Loader2 size={14} className="animate-spin text-accent" />
                Contacting GitHub — reading the repository tree…
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-300">
                <div className="h-full w-1/3 animate-indeterminate rounded-full bg-accent" />
              </div>
            </div>
          )}

          {progress && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 font-medium text-heading">
                  <Loader2 size={14} className="animate-spin text-accent" />
                  {progress.label || "Analyzing in your browser…"}
                </span>
                <span className="text-xs font-semibold tabular-nums text-heading">
                  {Math.round(progress.pct)}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-300">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-300"
                  style={{ width: `${Math.max(2, Math.min(100, progress.pct))}%` }}
                />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-line-200 bg-surface-200 px-4 py-3 text-xs leading-relaxed text-muted">
            <div className="flex items-start gap-2">
              <Cpu size={14} className="mt-0.5 shrink-0 text-muted" />
              <span>
                <span className="font-medium text-heading">Source code:</span> unpacked, scanned,
                and ranked in your browser. We never receive it — the AI report is built from a
                compact digest and a shortlist of key files, not your repository.
              </span>
            </div>
            <div className="mt-2 flex items-start gap-2">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-muted" />
              <span>
                <span className="font-medium text-heading">APK and EXE:</span> unpacked and
                inspected in your browser too. {RETENTION_ANSWER} The AI report gets the manifest
                or header summary, not the binary.{" "}
                <Link to="/privacy" className="font-medium text-accent underline-offset-2 hover:underline">
                  Full details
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
