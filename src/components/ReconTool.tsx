import { useCallback, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Boxes,
  FileText,
  FolderOpen,
  Radar,
  ShieldAlert,
  Sparkles,
  Workflow,
} from "lucide-react";
import type { ChatMsg, Progress, ProjectAnalysis, Settings, Tab } from "../lib/types";
import type { Provider } from "../lib/providers";
import { providerFromDrop } from "../lib/providers";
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
import { Btn, Card } from "./ui";

/** True when the user has configured a provider key (or a local/key-optional server). */
function isUsingOwnKey(s: Settings): boolean {
  if (getProvider(s.provider).keyOptional) return true;
  return Boolean(s.keys?.[s.provider] || s.apiKey);
}

function Welcome({ onImport, hasKey }: { onImport: () => void; hasKey: boolean }) {
  const features = [
    { icon: <FolderOpen size={18} />, title: "Import anything", desc: "Folder, ZIP, GitHub repo, APK or EXE — dropped anywhere." },
    { icon: <Boxes size={18} />, title: "Local scanning", desc: "Languages, frameworks, deps, entry points — all in your browser." },
    { icon: <Workflow size={18} />, title: "Architecture maps", desc: "Mermaid diagrams + plain-English architecture explanations." },
    { icon: <ShieldAlert size={18} />, title: "Security & quality", desc: "Heuristic secret scan, code quality review, README generator." },
    { icon: <Sparkles size={18} />, title: "Project assistant", desc: "Ask anything about the code — with your OpenRouter key." },
    { icon: <FileText size={18} />, title: "Export reports", desc: "Markdown, JSON, or print-to-PDF summaries." },
  ];
  return (
    <main className="flex min-w-0 flex-1 flex-col items-center overflow-y-auto bg-ink-900">
      <div className="flex w-full max-w-3xl flex-col items-center px-8 py-16">
        <div className="relative animate-fadeUp">
          <div className="absolute inset-0 -z-10 animate-pulseGold rounded-full" />
          <div className="flex h-28 w-28 items-center justify-center rounded-[28px] border border-gold-500/25 bg-gradient-to-b from-ink-750 to-ink-900 shadow-card">
            <Radar size={52} className="animate-spinSlow text-accent" />
          </div>
        </div>
        <h1 className="mt-8 animate-fadeUp text-[42px] font-extrabold tracking-tight text-heading">
          Understand any codebase <span className="text-accent">instantly</span>
        </h1>
        <p className="mt-4 max-w-xl animate-fadeUp text-center text-[16px] leading-relaxed text-muted">
          Upload any software project, repository, APK, executable, or archive — RECON AI scans it
          locally and explains the architecture in plain English. Static inspection only; no
          protections are bypassed.
        </p>
        <div className="mt-8 flex animate-fadeUp items-center gap-4">
          <Btn variant="primary" size="md" icon={<Sparkles size={16} />} onClick={onImport}>
            Start an analysis
          </Btn>
          {!hasKey && (
            <span className="text-[13px] text-muted">
              Tip: add an OpenRouter key in Settings for AI summaries & chat.
            </span>
          )}
        </div>

        <div className="mt-14 grid w-full animate-fadeUp grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title} className="p-5 transition-all hover:-translate-y-1 hover-lift">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gold-500/10 text-accent">
                {f.icon}
              </div>
              <div className="text-[14px] font-semibold text-heading">{f.title}</div>
              <div className="mt-1 text-[13px] leading-relaxed text-muted">{f.desc}</div>
            </Card>
          ))}
        </div>
      </div>
    </main>
  );
}

/**
 * The full RECON AI workspace — project import, scanning, analysis tabs and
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
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chat, setChat] = useState<Record<string, ChatMsg[]>>({});
  const [genBusy, setGenBusy] = useState<null | "architecture" | "quality" | "readme" | "diagram">(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  /** Sidebar drawer state below `lg`; the column is permanent from `lg` up. */
  const [navOpen, setNavOpen] = useState(false);
  /** Assistant drawer state below `lg`; the column is permanent from `lg` up. */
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

  const flashMsg = useCallback((msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(null), 3500);
  }, []);

  const persistHistory = useCallback((h: ProjectAnalysis[]) => {
    setHistory(h);
    saveHistory(h);
  }, []);

  const handleImport = useCallback(
    async (p: Provider | Promise<Provider>) => {
      const provider = await p;

      setProgress({ pct: 2, label: "Starting…" });
      try {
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

  /**
   * Read the ranked shortlist (Task 4).
   *
   * The digest lists which files matter and why; this pulls their actual
   * contents so the model reasons about real code. Capped at 10 files — the
   * whole point of ranking is to stay well under the context budget.
   *
   * Cached per project id: chat sends a message at a time and re-reading ten
   * files on every turn would be needlessly slow.
   */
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
          // The AI-authored diagram: Mermaid produced by the model, extracted
          // and stored like any other AI section so it persists in history.
          const raw = await client.chat(diagramPrompt(digest), { temperature: 0.25 });
          content = extractMermaid(raw);
        } else if (section === "architecture") {
          // Task 4: request the structured contract, then render it back to
          // Markdown so a single renderer serves both new structured answers
          // and prose stored in older saved history.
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
          [id]: [...next, { role: "assistant", content: `⚠️ ${e instanceof Error ? e.message : String(e)}` }],
        }));
      } finally {
        setChatBusy(false);
      }
    },
    [chat, readShortlist]
  );

  const askAboutFile = useCallback(
    async (path: string, content: string, explain = false) => {
      const question = explain ? `Explain this file in detail and highlight anything risky: ${path}` : `What does this file do, in context? ${path}`;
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
          flashMsg("Unsupported drop. Use a folder, .zip, .apk or .exe.");
        }
      } catch (err) {
        flashMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [handleImport, flashMsg]
  );

  const chatKey = current?.a.id ?? "";
  const chatMessagesForProject = chat[chatKey] ?? [];

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-ink-900 text-heading"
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
        onNew={() => setImportOpen(true)}
        onImport={() => setImportOpen(true)}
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

      <div className="flex min-h-0 flex-1">
        <Sidebar
          history={history}
          currentId={current?.a.id ?? null}
          onSelect={selectProject}
          onDelete={deleteProject}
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
          <Welcome onImport={() => setImportOpen(true)} hasKey={hasAiAccess} />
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
              setChatOpen(false);
            }}
            open={chatOpen}
            onClose={() => setChatOpen(false)}
          />
        )}
      </div>

      <ImportDialog open={importOpen} progress={progress} onClose={() => setImportOpen(false)} onImport={handleImport} />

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
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-ink-950/80 backdrop-blur-sm">
          <div className="rounded-3xl border-2 border-dashed border-gold-400 bg-gold-500/10 px-16 py-12 text-center">
            <div className="text-3xl font-bold text-accent-hi">Drop to analyze</div>
            <div className="mt-2 text-[14px] text-muted">Folder · ZIP · APK · EXE — inspected locally</div>
          </div>
        </div>
      )}

      {flash && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 animate-fadeUp rounded-xl border border-gold-500/40 bg-ink-800 px-5 py-3 text-[13px] text-accent-hi shadow-gold">
          {flash}
        </div>
      )}
    </div>
  );
}
