import { useCallback, useMemo, useRef, useState } from "react";
import type { DragEvent, FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  FileArchive,
  FolderOpen,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import type { ChatMsg, Progress, ProjectAnalysis, Settings, Tab } from "../lib/types";
import type { Provider } from "../lib/providers";
import {
  githubProvider,
  pickFolderBrowser,
  providerFromDrop,
  providerFromFile,
} from "../lib/providers";
import { loadHistory, loadSettings, saveHistory, saveSettings } from "../lib/store";
import { getProvider } from "../lib/providers/registry";
import { analyzeProject } from "../lib/recon/scanner";
import {
  buildDigest,
  chatMessages,
  createClient,
  diagramPrompt,
  extractMermaid,
  newAiSection,
  qualityPrompt,
  readmePrompt,
} from "../lib/recon/ai";
import { parseStructured, structuredPrompt, structuredToMarkdown } from "../lib/recon/structured";
import { useAuth } from "../lib/auth";
import { downloadText, printReport, reportJson, reportMarkdown } from "../lib/recon/export";
import { TopBar } from "./TopBar";
import { Sidebar } from "./Sidebar";
import { ChatPanel } from "./Chat";
import { Center } from "./Center";
import { ImportDialog } from "./ImportDialog";
import { ShareDialog } from "./ShareDialog";
import { SettingsDialog } from "./SettingsDialog";
import { Btn, cn } from "./ui";

/** True when the user has configured a provider key (or a local/key-optional server). */
function isUsingOwnKey(s: Settings): boolean {
  if (getProvider(s.provider).keyOptional) return true;
  return Boolean(s.keys?.[s.provider] || s.apiKey);
}

interface ExampleRepo {
  repo: string;
  lang: string;
  langColor: string;
  desc: string;
}

const EXAMPLE_REPOS: ExampleRepo[] = [
  {
    repo: "sindresorhus/is",
    lang: "TypeScript",
    langColor: "#3b6eb5",
    desc: "Runtime type-checking predicates with strict TypeScript types",
  },
  {
    repo: "chalk/chalk",
    lang: "JavaScript",
    langColor: "#b08b2e",
    desc: "Terminal string styling library with nested styles",
  },
  {
    repo: "expressjs/cors",
    lang: "JavaScript",
    langColor: "#b08b2e",
    desc: "Express middleware for configuring CORS headers",
  },
  {
    repo: "lukeed/clsx",
    lang: "TypeScript",
    langColor: "#3b6eb5",
    desc: "Tiny className builder with zero dependencies",
  },
];

function Welcome({
  onImportProvider,
  onTryExample,
  onOpenSettings,
  hasKey,
  busyExample,
  busy,
}: {
  onImportProvider: (p: Provider | Promise<Provider>) => Promise<void>;
  onTryExample: (repo: string) => void;
  onOpenSettings: () => void;
  hasKey: boolean;
  busyExample: string | null;
  busy: boolean;
}) {
  const [ghInput, setGhInput] = useState("");
  const [ghBusy, setGhBusy] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleChooseFolder = async () => {
    setLocalError(null);
    try {
      const p = await pickFolderBrowser();
      if (!p) {
        setLocalError(
          "This browser does not expose the folder picker. Use Chrome or Edge, or drop a ZIP archive."
        );
        return;
      }
      await onImportProvider(p);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleChooseFile = async (file: File | null) => {
    if (!file) return;
    setLocalError(null);
    try {
      await onImportProvider(providerFromFile(file));
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleZoneDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDropActive(false);
    const item = e.dataTransfer.items?.[0];
    if (!item) return;
    setLocalError(null);
    try {
      const p = await providerFromDrop(item);
      if (!p) {
        setLocalError("Unsupported drop. Use a folder, ZIP, APK, or EXE.");
        return;
      }
      await onImportProvider(p);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGithubSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const repo = ghInput.trim();
    if (!repo || busy || ghBusy) return;
    setLocalError(null);
    setGhBusy(true);
    try {
      await onImportProvider(githubProvider(repo));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setGhBusy(false);
    }
  };

  const disabled = busy || ghBusy;

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-ink-950">
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-6 py-8 sm:px-8 sm:py-10">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-heading sm:text-[30px]">
            Open a codebase to see where to start
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Inspect structure, key files, dependencies, and security signals locally in your browser.
          </p>
        </div>

        {/* Large drop area with Choose folder and Choose file buttons */}
        <section aria-label="Import sources">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDropActive(true);
            }}
            onDragLeave={() => setDropActive(false)}
            onDrop={handleZoneDrop}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
              dropActive
                ? "border-accent bg-accent-soft"
                : "border-line-300 bg-card hover:border-line-400"
            )}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-200 bg-surface-200 text-muted">
              <Upload size={18} />
            </div>
            <div className="mt-4 text-[15px] font-medium text-heading">
              Drop a folder, ZIP, APK, or EXE here
            </div>
            <p className="mt-1 text-[13px] text-muted">
              Files are unpacked and analyzed in your browser. Nothing is uploaded.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Btn
                type="button"
                variant="outline"
                icon={<FolderOpen size={15} />}
                onClick={handleChooseFolder}
                disabled={disabled}
              >
                Choose folder
              </Btn>
              <Btn
                type="button"
                variant="outline"
                icon={<FileArchive size={15} />}
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled}
              >
                Choose file
              </Btn>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.apk,.aab,.exe,.dll,.msi"
              className="hidden"
              onChange={(e) => {
                void handleChooseFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </div>

          {/* Direct GitHub repo input */}
          <form onSubmit={handleGithubSubmit} className="mt-4">
            <label htmlFor="welcome-github-input" className="block text-[13px] font-medium text-heading">
              Or open a public GitHub repository
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="welcome-github-input"
                type="text"
                value={ghInput}
                onChange={(e) => setGhInput(e.target.value)}
                placeholder="owner/repo or https://github.com/owner/repo"
                disabled={disabled}
                className="min-w-0 flex-1 rounded-lg border border-line-300 bg-card px-3 py-2 font-mono text-[13px] text-heading placeholder:font-sans placeholder:text-faint outline-none transition-colors focus:border-accent"
              />
              <Btn type="submit" variant="primary" disabled={!ghInput.trim() || disabled}>
                {ghBusy ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Loading…
                  </>
                ) : (
                  "Analyze"
                )}
              </Btn>
            </div>
          </form>

          {localError && (
            <div
              role="alert"
              className="mt-3 rounded-xl border px-4 py-3 text-[13px]"
              style={{
                borderColor: "var(--rose-border)",
                background: "var(--rose-soft)",
                color: "var(--rose-text)",
              }}
            >
              {localError}
            </div>
          )}
        </section>

        {/* Plain list of four example repositories */}
        <section aria-label="Try an example repository">
          <h2 className="mb-2 text-[13px] font-medium text-muted">Example repositories</h2>
          <div className="divide-y divide-line-200 overflow-hidden rounded-xl border border-line-200 bg-card">
            {EXAMPLE_REPOS.map((ex) => {
              const isThisBusy = busyExample === ex.repo;
              return (
                <button
                  type="button"
                  key={ex.repo}
                  onClick={() => onTryExample(ex.repo)}
                  disabled={disabled}
                  className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-surface-200 disabled:opacity-55"
                >
                  <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                    <span className="shrink-0 font-mono text-[13px] font-medium text-heading">
                      {ex.repo}
                    </span>
                    <span className="block truncate text-[13px] text-muted">{ex.desc}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-muted">
                    {isThisBusy ? (
                      <Loader2 size={14} className="animate-spin text-accent" />
                    ) : (
                      <>
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ background: ex.langColor }}
                          aria-hidden="true"
                        />
                        <span>{ex.lang}</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {!hasKey && (
          <p className="text-xs text-muted">
            Static analysis works without an API key.{" "}
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-medium text-accent underline-offset-2 hover:underline"
            >
              Connect an AI provider
            </button>{" "}
            to ask questions or generate architecture notes.
          </p>
        )}
      </div>
    </main>
  );
}

/**
 * The full RECON AI workspace — project import, scanning, analysis views and
 * assistant. Rendered at the public /app route — no account required.
 */
export function ReconTool({ onBack }: { onBack?: () => void }) {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [history, setHistory] = useState<ProjectAnalysis[]>(loadHistory);
  const hasAiAccess = isUsingOwnKey(settings);
  const [current, setCurrent] = useState<{ a: ProjectAnalysis; provider: Provider | null } | null>(() => {
    const h = loadHistory();
    return h.length ? { a: h[0], provider: null } : null;
  });
  const [tab, setTab] = useState<Tab>("overview");
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busyExample, setBusyExample] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chat, setChat] = useState<Record<string, ChatMsg[]>>({});
  const [genBusy, setGenBusy] = useState<null | "architecture" | "quality" | "readme" | "diagram">(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  /** Sidebar drawer state below 768px (`md`). */
  const [navOpen, setNavOpen] = useState(false);
  /** Assistant right panel — closed by default so content gets the width. */
  const [chatOpen, setChatOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const { user } = useAuth();
  const navigate = useNavigate();

  /** Every file path in the current project — used to validate chat citations. */
  const knownPaths = useMemo(
    () => new Set((current?.a.flat ?? []).filter((f) => !f.isDir).map((f) => f.path)),
    [current]
  );

  const currentRef = useRef(current);
  currentRef.current = current;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const historyRef = useRef(history);
  historyRef.current = history;
  const flashTimerRef = useRef<number | null>(null);

  const flashMsg = useCallback((msg: string) => {
    setFlash(msg);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setFlash(null);
      flashTimerRef.current = null;
    }, 4000);
  }, []);

  const persistHistory = useCallback((h: ProjectAnalysis[]) => {
    setHistory(h);
    saveHistory(h);
  }, []);

  const handleImport = useCallback(
    async (p: Provider | Promise<Provider>) => {
      setProgress({ pct: 2, label: "Starting…" });
      try {
        const provider = await p;
        const a = await analyzeProject(provider, (pr) => setProgress(pr));
        setCurrent({ a, provider });
        setTab("overview");
        setSelectedFile(null);
        persistHistory([a, ...historyRef.current.filter((x) => x.id !== a.id)]);
        flashMsg(`Imported ${a.name}`);
      } catch (e) {
        flashMsg(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
        throw e;
      } finally {
        setProgress(null);
      }
    },
    [persistHistory, flashMsg]
  );

  const handleTryExample = useCallback(
    async (repo: string) => {
      if (busyExample || progress) return;
      setBusyExample(repo);
      try {
        await handleImport(githubProvider(repo));
      } catch {
        /* handleImport already reports the error in the status bar */
      } finally {
        setBusyExample(null);
      }
    },
    [busyExample, progress, handleImport]
  );

  const selectProject = useCallback((a: ProjectAnalysis) => {
    setCurrent({ a, provider: null });
    setTab("overview");
    setSelectedFile(null);
  }, []);

  const deleteProject = useCallback(
    (id: string) => {
      const h = historyRef.current.filter((x) => x.id !== id);
      persistHistory(h);
      if (currentRef.current?.a.id === id) {
        const next = h[0];
        setCurrent(next ? { a: next, provider: null } : null);
        setSelectedFile(null);
      }
    },
    [persistHistory]
  );

  const readFile = useCallback(async (path: string): Promise<string | null> => {
    const p = currentRef.current?.provider;
    if (!p) return null;
    return p.readText(path);
  }, []);

  const setSection = useCallback(
    (key: "architecture" | "quality" | "readme" | "diagram", content: string) => {
      const c = currentRef.current;
      if (!c) return;
      const a2 = { ...c.a, [key]: newAiSection(content, settingsRef.current) };
      setCurrent({ ...c, a: a2 });
      persistHistory(historyRef.current.map((x) => (x.id === a2.id ? a2 : x)));
    },
    [persistHistory]
  );

  const shortlistCache = useRef<Record<string, Array<{ path: string; content: string }>>>({});
  const readShortlist = useCallback(async (a: ProjectAnalysis) => {
    const cached = shortlistCache.current[a.id];
    if (cached) return cached;
    const p = currentRef.current?.provider;
    if (!p || !a.keyFiles?.length) return [];
    const out: Array<{ path: string; content: string }> = [];
    for (const f of a.keyFiles.slice(0, 10)) {
      const text = await p.readText(f.path).catch(() => null);
      if (typeof text === "string" && text.trim()) out.push({ path: f.path, content: text });
    }
    shortlistCache.current[a.id] = out;
    return out;
  }, []);

  const generate = useCallback(
    async (section: "architecture" | "quality" | "readme" | "diagram") => {
      const c = currentRef.current;
      if (!c || genBusy) return;

      const s = settingsRef.current;

      setGenBusy(section);
      try {
        const client = createClient(s);
        const shortlist = await readShortlist(c.a);
        const digest = buildDigest(c.a, {
          keyFiles: c.a.keyFiles,
          moduleGraph: c.a.moduleGraph,
          fileContents: shortlist,
        });

        let content: string;
        if (section === "diagram") {
          const raw = await client.chat(diagramPrompt(digest), { temperature: 0.25 });
          content = extractMermaid(raw);
        } else if (section === "architecture") {
          const raw = await client.chat(structuredPrompt(digest), { temperature: 0.2 });
          const { data } = parseStructured(raw);
          content = structuredToMarkdown(data);
        } else {
          const msgs = section === "quality" ? qualityPrompt(digest) : readmePrompt(digest);
          content = await client.chat(msgs, { temperature: 0.3 });
        }

        setSection(section, content);
        flashMsg(`AI ${section} generated`);
      } catch (e) {
        flashMsg(`AI error: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setGenBusy(null);
      }
    },
    [genBusy, setSection, flashMsg, readShortlist]
  );

  const sendChat = useCallback(
    async (question: string, fileContext?: { path: string; content: string }) => {
      const c = currentRef.current;
      if (!c) return;
      const s = settingsRef.current;
      const id = c.a.id;

      const shortlist = await readShortlist(c.a);
      const digest = buildDigest(c.a, {
        filePath: fileContext?.path,
        fileContent: fileContext?.content,
        keyFiles: c.a.keyFiles,
        moduleGraph: c.a.moduleGraph,
        fileContents: shortlist,
      });
      const historyMsgs = chat[id] ?? [];
      const next: ChatMsg[] = [...historyMsgs, { role: "user", content: question }];
      setChat((ch) => ({ ...ch, [id]: next }));
      setChatBusy(true);
      try {
        const client = createClient(s);
        const reply = await client.chat(chatMessages(digest, question, historyMsgs));
        setChat((ch) => ({ ...ch, [id]: [...next, { role: "assistant", content: reply }] }));
      } catch (e) {
        setChat((ch) => ({
          ...ch,
          [id]: [...next, { role: "assistant", content: `Error: ${e instanceof Error ? e.message : String(e)}` }],
        }));
      } finally {
        setChatBusy(false);
      }
    },
    [chat, readShortlist]
  );

  const askAboutFile = useCallback(
    async (path: string, content: string, explain = false) => {
      setChatOpen(true);
      const question = explain
        ? `Explain this file in detail and highlight anything risky: ${path}`
        : `What does this file do, in context? ${path}`;
      await sendChat(question, { path, content });
    },
    [sendChat]
  );

  const doExport = useCallback(
    (kind: "md" | "json" | "pdf") => {
      const c = currentRef.current;
      if (!c) return;
      const slug = c.a.name.replace(/[^\w.-]+/g, "_");
      try {
        if (kind === "md") downloadText(`recon-${slug}.md`, reportMarkdown(c.a), "text/markdown");
        else if (kind === "json") downloadText(`recon-${slug}.json`, reportJson(c.a), "application/json");
        else printReport(c.a);
        flashMsg("Export started");
      } catch (e) {
        flashMsg(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [flashMsg]
  );

  const handleDrop = useCallback(
    async (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const item = e.dataTransfer.items?.[0];
      if (!item) return;
      try {
        const p = await providerFromDrop(item);
        if (p) {
          await handleImport(p);
        } else {
          flashMsg("Unsupported drop. Use a folder, ZIP, APK, or EXE.");
        }
      } catch (err) {
        flashMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [handleImport, flashMsg]
  );

  const chatKey = current?.a.id ?? "";
  const chatMessagesForProject = chat[chatKey] ?? [];
  const flashIsError = Boolean(flash && /(failed|error|unsupported)/i.test(flash));
  const highSecurityCount = current
    ? current.a.security.filter((f) => f.severity === "high").length
    : 0;

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-ink-950 text-heading"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <TopBar
        progress={progress}
        hasProject={!!current}
        chatOpen={chatOpen}
        onNew={() => setImportOpen(true)}
        onExport={doExport}
        onSettings={() => setSettingsOpen(true)}
        onBack={onBack}
        onToggleNav={() => setNavOpen((v) => !v)}
        onToggleChat={() => {
          setNavOpen(false);
          setChatOpen((v) => !v);
        }}
        onShare={() => setShareOpen(true)}
      />

      {flash && (
        <div
          role="status"
          aria-live="polite"
          className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-[13px] font-medium"
          style={
            flashIsError
              ? {
                  background: "var(--rose-soft)",
                  borderColor: "var(--rose-border)",
                  color: "var(--rose-text)",
                }
              : {
                  background: "var(--surface-2)",
                  borderColor: "var(--line-2)",
                  color: "var(--text)",
                }
          }
        >
          <div className="flex min-w-0 items-center gap-2">
            {flashIsError ? (
              <AlertCircle size={15} className="shrink-0" />
            ) : (
              <CheckCircle2 size={15} className="shrink-0 text-accent" />
            )}
            <span className="truncate">{flash}</span>
          </div>
          <button
            type="button"
            onClick={() => setFlash(null)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded-lg p-1 text-muted transition-colors hover:bg-surface-300 hover:text-heading"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <Sidebar
          history={history}
          currentId={current?.a.id ?? null}
          onSelect={selectProject}
          onDelete={deleteProject}
          tab={tab}
          setTab={setTab}
          highSecurityCount={highSecurityCount}
          tree={current?.a.tree ?? []}
          selectedFile={selectedFile}
          onSelectFile={(p) => {
            setSelectedFile(p);
            setTab("file");
            setNavOpen(false);
          }}
          open={navOpen}
          onClose={() => setNavOpen(false)}
        />

        {current ? (
          <Center
            a={current.a}
            tab={tab}
            setTab={setTab}
            selectedFile={selectedFile}
            setSelectedFile={setSelectedFile}
            readFile={readFile}
            onAskFile={askAboutFile}
            onGenerate={generate}
            genBusy={genBusy}
            hasKey={hasAiAccess}
            onOpenSettings={() => setSettingsOpen(true)}
            history={history}
            onSelectProject={selectProject}
          />
        ) : (
          <Welcome
            onImportProvider={handleImport}
            onTryExample={handleTryExample}
            onOpenSettings={() => setSettingsOpen(true)}
            hasKey={hasAiAccess}
            busyExample={busyExample}
            busy={Boolean(progress || busyExample)}
          />
        )}

        {current && (
          <ChatPanel
            messages={chatMessagesForProject}
            busy={chatBusy}
            model={settings.model}
            hasKey={hasAiAccess}
            selectedFile={selectedFile}
            suggestions={current.a.suggestions}
            knownPaths={knownPaths}
            onSend={(t) => sendChat(t)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenFile={(p) => {
              setSelectedFile(p);
              setTab("file");
            }}
            open={chatOpen}
            onClose={() => setChatOpen(false)}
          />
        )}
      </div>

      <ImportDialog
        open={importOpen}
        progress={progress}
        onClose={() => setImportOpen(false)}
        onImport={handleImport}
      />

      <ShareDialog
        open={shareOpen}
        analysis={current?.a ?? null}
        signedIn={Boolean(user)}
        onSignIn={() => {
          setShareOpen(false);
          navigate("/login");
        }}
        onClose={() => setShareOpen(false)}
      />

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(s) => {
          setSettingsState(s);
          saveSettings(s);
          flashMsg("Settings saved");
        }}
      />

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/45">
          <div className="rounded-xl border border-dashed border-accent bg-card px-10 py-8 text-center shadow-lift-hover">
            <div className="text-xl font-semibold text-heading">Drop to analyze</div>
            <div className="mt-2 text-sm text-muted">
              Folder, ZIP, APK, or EXE — inspected locally
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
