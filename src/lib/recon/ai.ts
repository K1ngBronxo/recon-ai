// AI provider abstraction. OpenRouter is the default backend; the client
// interface lets future providers (Gemini, local Ollama, etc.) drop in
// without touching the UI. Prompts are designed around a compact project
// digest so only concise context is ever sent to the model.
import type { AiSection, ChatMsg, KeyFile, ModuleGraphNode, ProjectAnalysis, Settings } from "../types";
import { fmtBytes, fmtCount } from "../store";
import { getProvider, PROVIDER_MODELS } from "../providers/registry";
import { graphDigest } from "./rank";

export interface AIProviderDef {
  id: string;
  label: string;
}

/**
 * OpenRouter's curated model list.
 *
 * Re-exported from the registry rather than duplicated, so there is one list per
 * provider. The registry is a plain module with no side effects, so this is a
 * static import.
 */
export const OPENROUTER_MODELS: AIProviderDef[] = (PROVIDER_MODELS.openrouter ?? []).map((id) => ({
  id,
  label: id,
}));

export interface AIClient {
  id: string;
  chat(messages: ChatMsg[], opts?: { temperature?: number }): Promise<string>;
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Refuse the request when the BROWSER, not the network, is what will block it.
 *
 * An HTTPS page cannot call an HTTP endpoint (mixed content) — Chrome kills the
 * request before it leaves, and fetch reports it as the useless "Failed to
 * fetch". Loopback is exempt-ish but still needs CORS/PNA preflights. Saying
 * this up front turns a dead error into a fixable instruction.
 */
function assertReachableUrl(endpoint: string, label: string): void {
  let u: URL | null = null;
  try {
    u = new URL(endpoint);
  } catch {
    throw new Error(`${label}: "${endpoint}" is not a valid URL.`);
  }
  const pageIsHttps = typeof location !== "undefined" && location.protocol === "https:";
  const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  if (pageIsHttps && u.protocol === "http:" && !isLoopback) {
    throw new Error(
      `${label} endpoint must use https:// — this page is served over HTTPS, and browsers block plain-HTTP calls to remote hosts (mixed content). Serve ${u.host} over TLS, or run RECON AI locally to use it.`
    );
  }
  if (pageIsHttps && u.protocol === "http:" && isLoopback) {
    throw new Error(
      `${label} is on this machine, but the browser may still require CORS preflights from an HTTPS page. Start the server with permissive CORS (for Ollama: set OLLAMA_ORIGINS=* and restart), or run RECON AI locally.`
    );
  }
}

async function chatOpenRouter(
  settings: Settings,
  messages: ChatMsg[],
  opts?: { temperature?: number },
  url = OPENROUTER_URL
): Promise<string> {
  if (!settings.apiKey) throw new Error("No API key configured. Open Settings and add your OpenRouter key.");
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${settings.apiKey}`,
          "HTTP-Referer": "https://recon-ai.local",
          "X-Title": "RECON AI",
        },
        body: JSON.stringify({
          model: settings.model || "openrouter/auto",
          messages,
          temperature: opts?.temperature ?? 0.3,
          max_tokens: 4000,
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`OpenRouter ${res.status}: ${body.slice(0, 300)}`);
      }
      const j = await res.json();
      const content = j?.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) throw new Error("Empty model response");
      return content;
    } catch (e) {
      lastErr = e;
      if (attempt < 2) await sleep(1000 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function chatOllama(
  settings: Settings,
  messages: ChatMsg[],
  opts?: { temperature?: number },
  baseUrl?: string
): Promise<string> {
  const base = (baseUrl || settings.ollamaUrl || "http://localhost:11434").replace(/\/+$/, "");
  assertReachableUrl(base, "Ollama");
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: settings.model || "llama3.2",
      messages,
      stream: false,
      options: { temperature: opts?.temperature ?? 0.3 },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama ${res.status}: ${body.slice(0, 200)}`);
  }
  const j = await res.json();
  if (typeof j?.message?.content === "string") return j.message.content;
  throw new Error("Ollama returned no content - is the model pulled?");
}

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

/** OpenAI-compatible providers share one request shape. */
async function chatOpenAICompatible(
  url: string,
  key: string,
  model: string,
  label: string,
  messages: ChatMsg[],
  opts?: { temperature?: number }
): Promise<string> {
  if (!key) throw new Error(`No ${label} API key configured. Add one in Settings.`);
  assertReachableUrl(url, label);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts?.temperature ?? 0.3,
      max_tokens: 4000,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${label} ${res.status}: ${body.slice(0, 300)}`);
  }
  const j = await res.json();
  const content = j?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error(`${label} returned an empty response.`);
  return content;
}

async function chatAnthropic(
  key: string,
  model: string,
  messages: ChatMsg[],
  opts?: { temperature?: number },
  baseUrl?: string
): Promise<string> {
  if (!key) throw new Error("No Anthropic API key configured. Add one in Settings.");
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const rest = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
  const url = `${(baseUrl || ANTHROPIC_URL.replace(/\/messages$/, "")).replace(/\/+$/, "")}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      // Required for browser-originated calls.
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: model || "claude-sonnet-4-20250514",
      max_tokens: 4000,
      temperature: opts?.temperature ?? 0.3,
      ...(system ? { system } : {}),
      messages: rest,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Anthropic ${res.status}: ${body.slice(0, 300)}`);
  }
  const j = await res.json();
  const text = j?.content?.map((c: any) => c?.text ?? "").join("") ?? "";
  if (!text.trim()) throw new Error("Anthropic returned an empty response.");
  return text;
}

async function chatGoogle(
  key: string,
  model: string,
  messages: ChatMsg[],
  opts?: { temperature?: number },
  baseUrl?: string
): Promise<string> {
  if (!key) throw new Error("No Google API key configured. Add one in Settings.");
  const m = model || "gemini-2.5-flash";
  const system = messages.filter((x) => x.role === "system").map((x) => x.content).join("\n\n");
  const contents = messages
    .filter((x) => x.role !== "system")
    .map((x) => ({ role: x.role === "assistant" ? "model" : "user", parts: [{ text: x.content }] }));
  const base = (baseUrl || GOOGLE_URL).replace(/\/+$/, "");
  const res = await fetch(`${base}/models/${m}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents,
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig: { temperature: opts?.temperature ?? 0.3, maxOutputTokens: 4000 },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Google ${res.status}: ${body.slice(0, 300)}`);
  }
  const j = await res.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? "").join("") ?? "";
  if (!text.trim()) throw new Error("Google returned an empty response.");
  return text;
}

/** Resolve the key for a provider, preferring the per-provider store. */
function keyFor(settings: Settings, provider: string): string {
  return settings.keys?.[provider] || settings.apiKey || "";
}

/** Resolve the base URL, honouring a per-provider override. */
function baseUrlFor(settings: Settings, provider: string): string {
  const override = settings.baseUrls?.[provider];
  if (override && override.trim()) return override.trim().replace(/\/+$/, "");
  if (provider === "ollama" && settings.ollamaUrl) return settings.ollamaUrl.trim().replace(/\/+$/, "");
  return getProvider(provider).baseUrl.replace(/\/+$/, "");
}

/**
 * Build the chat client for the configured provider.
 *
 * Driven entirely by `lib/providers/registry.ts`: adding a provider there makes
 * it work here with no change. The client talks only to the provider the user
 * configured; there is no server-side AI key.
 */
export function createClient(settings: Settings): AIClient {
  const def = getProvider(settings.provider);
  const key = keyFor(settings, def.id);

  if (def.transport === "ollama") {
    const base = baseUrlFor(settings, def.id);
    return { id: "ollama", chat: (m, o) => chatOllama(settings, m, o, base) };
  }

  if (def.transport === "anthropic") {
    return {
      id: def.id,
      chat: (m, o) => chatAnthropic(key, settings.model || def.defaultModel, m, o, baseUrlFor(settings, def.id)),
    };
  }

  if (def.transport === "google") {
    return {
      id: def.id,
      chat: (m, o) => chatGoogle(key, settings.model || def.defaultModel, m, o, baseUrlFor(settings, def.id)),
    };
  }

  // Everything else is OpenAI-compatible.
  if (!key && !def.keyOptional) {
    throw new Error(`No ${def.label} API key configured. Add one in Settings.`);
  }

  const url = `${baseUrlFor(settings, def.id)}/chat/completions`;
  const model = settings.model || def.defaultModel;

  // OpenRouter has two extra headers that identify the caller and get better
  // routing, so it keeps its dedicated path.
  if (def.id === "openrouter") {
    return {
      id: def.id,
      chat: (m, o) => chatOpenRouter({ ...settings, apiKey: key, model }, m, o, url),
    };
  }

  return {
    id: def.id,
    chat: (m, o) => chatOpenAICompatible(url, key, model, def.label, m, o),
  };
}

// ---------------------------------------------------------------------------
// Context digest
// ---------------------------------------------------------------------------

function treeDigest(nodes: Array<{ name: string; path: string; isDir: boolean; children: any[] }>, depth = 0, maxDepth = 3, budget = 90): string[] {
  if (depth > maxDepth || budget <= 0) return [];
  const out: string[] = [];
  for (const n of nodes) {
    if (budget <= 0) break;
    budget--;
    const indent = "  ".repeat(depth);
    out.push(`${indent}${n.isDir ? "📁" : "📄"} ${n.path}`);
    if (n.isDir && n.children.length) out.push(...treeDigest(n.children, depth + 1, maxDepth, budget));
  }
  return out;
}

export function buildDigest(
  a: ProjectAnalysis,
  opts?: {
    filePath?: string;
    fileContent?: string;
    /** Ranked shortlist from rankKeyFiles (Task 4). */
    keyFiles?: KeyFile[];
    /** Inferred module graph from rankKeyFiles (Task 4). */
    moduleGraph?: ModuleGraphNode[];
    /** Contents of the shortlisted files, read by the caller. */
    fileContents?: Array<{ path: string; content: string }>;
  }
): string {
  const lines: string[] = [];
  lines.push(`PROJECT: ${a.name} (${a.label})`);
  lines.push(`SOURCE: ${a.kind} — ${fmtCount(a.fileCount)} files, ${fmtBytes(a.totalSize)}`);
  if (a.languages.length) lines.push(`LANGUAGES: ${a.languages.slice(0, 8).map((l) => `${l.name} (${l.files})`).join(", ")}`);
  if (a.frameworks.length) lines.push(`FRAMEWORKS: ${a.frameworks.map((f) => `${f.name} (${Math.round(f.confidence * 100)}%)`).join(", ")}`);
  if (a.entryPoints.length) lines.push(`ENTRY POINTS: ${a.entryPoints.slice(0, 6).join("; ")}`);
  if (a.buildSystems.length) lines.push(`BUILD: ${a.buildSystems.join(", ")}`);
  lines.push(`MANIFESTS: ${a.manifests.join(", ") || "none"}`);
  if (a.deps.length) {
    lines.push(`DEPENDENCIES (${a.deps.length}): ${a.deps.slice(0, 40).map((d) => `${d.name}@${d.version}`).join(", ")}${a.deps.length > 40 ? " …" : ""}`);
  }
  if (a.security.filter((f) => f.severity === "high").length) {
    lines.push(`HIGH-RISK FINDINGS: ${a.security.filter((f) => f.severity === "high").map((f) => f.message).join("; ")}`);
  }

  // Format-specific facts, when the import produced them.
  if (a.apkMeta) {
    const m = a.apkMeta;
    lines.push("");
    lines.push("ANDROID PACKAGE:");
    if (m.packageName) lines.push(`  package: ${m.packageName}${m.versionName ? ` v${m.versionName}` : ""}`);
    if (m.permissions.length) lines.push(`  permissions (${m.permissions.length}): ${m.permissions.slice(0, 25).join(", ")}`);
    if (m.riskyPermissions.length) lines.push(`  RISKY permissions: ${m.riskyPermissions.join(", ")}`);
    if (m.activities.length) lines.push(`  activities: ${m.activities.slice(0, 10).join(", ")}`);
    if (m.services.length) lines.push(`  services: ${m.services.slice(0, 10).join(", ")}`);
    if (m.receivers.length) lines.push(`  receivers: ${m.receivers.slice(0, 10).join(", ")}`);
    if (m.sdkHints.length) lines.push(`  third-party SDKs detected: ${m.sdkHints.slice(0, 20).join(", ")}`);
    if (m.abis.length) lines.push(`  native ABIs: ${m.abis.join(", ")}`);
  }

  if (a.peMeta) {
    const p = a.peMeta;
    lines.push("");
    lines.push("BINARY HEADER (basic inspection — no disassembly):");
    if (p.machine) lines.push(`  machine: ${p.machine}`);
    if (p.subsystem) lines.push(`  subsystem: ${p.subsystem}`);
    if (p.timestamp) lines.push(`  compiled: ${p.timestamp}`);
    if (p.isDotNet) lines.push("  .NET assembly: yes");
    if (p.isUPX) lines.push("  UPX-packed: yes");
    if (p.imports.length) lines.push(`  imported libraries: ${p.imports.slice(0, 25).join(", ")}`);
    if (p.sections.length) lines.push(`  sections: ${p.sections.map((s) => s.name).join(", ")}`);
  }

  if (a.strings?.length) {
    lines.push("");
    lines.push(`NOTABLE STRINGS (${a.strings.length}):`);
    lines.push(a.strings.slice(0, 40).join("\n"));
  }

  // The ranked shortlist — this is what replaces "dump the whole repo".
  if (opts?.keyFiles?.length) {
    lines.push("");
    lines.push(`MOST IMPORTANT FILES (ranked, ${opts.keyFiles.length} of ${fmtCount(a.fileCount)}):`);
    for (const f of opts.keyFiles) {
      lines.push(`  ${f.path} — ${f.reasons.join("; ")}`);
    }
  }

  if (opts?.moduleGraph?.length) {
    lines.push("");
    lines.push("MODULE DEPENDENCY GRAPH (top modules by importance):");
    lines.push(...graphDigest(opts.moduleGraph));
  }

  if (opts?.fileContents?.length) {
    lines.push("");
    lines.push("SHORTLISTED FILE CONTENTS:");
    for (const f of opts.fileContents) {
      lines.push("");
      lines.push(`--- ${f.path} ---`);
      lines.push("```");
      lines.push(f.content.slice(0, 6000));
      lines.push("```");
    }
  }

  lines.push("");
  lines.push("FILE TREE (top levels):");
  lines.push(...treeDigest(a.tree));

  if (opts?.filePath) {
    lines.push("");
    lines.push(`SELECTED FILE: ${opts.filePath}`);
    lines.push(`FILE CONTENT (${(opts.fileContent ?? "").length} chars):`);
    lines.push("```");
    lines.push((opts.fileContent ?? "").slice(0, 8000));
    lines.push("```");
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

const SYS = "You are RECON AI, an expert software analyst that explains codebases in plain English. Be concrete, structured with Markdown headings and bullet lists, and honest about uncertainty. Never invent files or dependencies that are not shown in the context.";

export function architecturePrompt(digest: string): ChatMsg[] {
  return [
    { role: "system", content: SYS },
    {
      role: "user",
      content: `Analyze this project and explain its architecture in simple language.\n\n${digest}\n\nCover: 1) project purpose, 2) overall architecture, 3) data flow, 4) main modules and their responsibilities, 5) key components, 6) configuration, 7) build & run process. End with 3-5 "first things to understand" tips.`,
    },
  ];
}

export function qualityPrompt(digest: string): ChatMsg[] {
  return [
    { role: "system", content: SYS },
    {
      role: "user",
      content: `Review the code quality of this project based on the context below.\n\n${digest}\n\nCover: overall maintainability (score 0-10), complexity hotspots, naming consistency, project organization, and a prioritized list of suggested improvements. Be specific but don't guess about code you can't see.`,
    },
  ];
}

export function readmePrompt(digest: string): ChatMsg[] {
  return [
    { role: "system", content: SYS },
    {
      role: "user",
      content: `Write a README.md for this project based on the context below.\n\n${digest}\n\nInclude: overview, install steps (from the detected tooling), project structure explanation, main features, usage examples, and a suggested README skeleton. Output raw Markdown only.`,
    },
  ];
}

/**
 * The AI-authored architecture diagram.
 *
 * Unlike the naming-heuristic Mermaid in `recon/mermaid.ts`, this asks the model
 * to reason about the actual module graph and file tree and produce a
 * purposeful diagram: layered, labelled, with real dependency directions.
 * The schema is deliberately narrow (flowchart, the four classes below) because
 * the output is rendered, not read — a stray syntax error would blank the tab.
 */
export function diagramPrompt(digest: string): ChatMsg[] {
  return [
    {
      role: "system",
      content:
        "You are RECON AI, an expert software architect that produces precise architecture diagrams. You output ONLY a Mermaid flowchart code block, no prose, no fences beyond the code block itself.",
    },
    {
      role: "user",
      content: `Produce a Mermaid **flowchart TD** diagram of this system's architecture.\n\n${digest}\n\nRules:\n- Start with exactly: flowchart TD\n- Define and use these four classDefs at the end:\n  classDef entry fill:#2A2208,stroke:#F3D67A,color:#FBE9B7,font-weight:bold;\n  classDef ui fill:#1C1A10,stroke:#D4AF37,color:#E8C15A;\n  classDef server fill:#101820,stroke:#3B82F6,color:#93C5FD;\n  classDef data fill:#0F1A12,stroke:#34D399,color:#6EE7B7;\n- 6 to 14 nodes, grouped by layer (entry, UI/client, API/services, data/external).\n- Every edge must reflect a REAL dependency visible in the context; label the edge with the mechanism (HTTP, import, SQL, queue, SDK call) when it is knowable.\n- Node labels are short: file or module names from the tree, never invented.\n- Include subgraphs for distinct layers or processes when they exist.\n- Attach classes with ::: and a final class assignment line per class.\n- No click/interactive statements, no themes, no init directives.\n\nOutput the Mermaid code block and nothing else.`,
    },
  ];
}

/** Pull the Mermaid body out of a model reply that may add fences or prose. */
export function extractMermaid(text: string): string {
  const fenced = /```(?:mermaid)?\s*\n([\s\S]*?)```/.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  // A diagram without a valid header cannot render; say so plainly.
  if (!/^(flowchart|graph)\b/.test(body)) {
    throw new Error("The model did not return a Mermaid flowchart. Try regenerating.");
  }
  return body;
}

export function explainFilePrompt(digest: string, filePath: string): ChatMsg[] {
  return [
    { role: "system", content: SYS },
    {
      role: "user",
      content: `Explain this file in the context of the project.\n\n${digest}\n\nExplain what ${filePath} does, its purpose, what it depends on, what depends on it (if inferable), and anything notable or risky. Use Markdown with short sections.`,
    },
  ];
}

export function chatMessages(digest: string, question: string, history: ChatMsg[]): ChatMsg[] {
  const context: ChatMsg = {
    role: "system",
    content: `${SYS}\n\nProject context:\n${digest}`,
  };
  return [context, ...history.slice(-8), { role: "user", content: question }];
}

export function newAiSection(content: string, settings: Settings): AiSection {
  return { content, model: settings.model || "unknown", generatedAt: Date.now() };
}
