export type SourceKind = "folder" | "zip" | "github" | "apk" | "exe";

export interface FileEntry {
  path: string;
  isDir: boolean;
  size: number;
}

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  children: TreeNode[];
}

export interface LangInfo {
  name: string;
  files: number;
  confidence: number;
  color: string;
}

export interface FrameworkInfo {
  name: string;
  confidence: number;
  source: string;
  role: "framework" | "library" | "runtime" | "build";
}

export interface Dependency {
  name: string;
  version: string;
  kind: "runtime" | "dev" | "unknown";
  manifest: string;
  pinned: boolean;
}

export interface ManifestDep {
  manifest: string;
  kind: string;
  runtime: number;
  dev: number;
  total: number;
  parseError?: string;
}

export type Severity = "high" | "medium" | "low" | "info";

export interface SecurityFinding {
  severity: Severity;
  category: string;
  message: string;
  file?: string;
  line?: number;
  evidence?: string;
}

export interface DepSummary {
  runtime: number;
  dev: number;
  unpinned: string[];
  duplicates: string[];
  heavyManifests: string[];
  byManifest: ManifestDep[];
}

export interface AiSection {
  content: string;
  model?: string;
  generatedAt: number;
}

// ---------------------------------------------------------------------------
// Structured AI output (Task 4 contract). The schema is shared by every model
// request so the rendered report stays consistent across providers.
// ---------------------------------------------------------------------------

export interface ArchitectureModule {
  name: string;
  path?: string;
  purpose: string;
  depends_on?: string[];
}

export interface Architecture {
  modules: ArchitectureModule[];
  data_flow: string;
}

export interface SecuritySummary {
  secrets: string[];
  risky_permissions: string[];
  outdated_deps: string[];
  suspicious_calls: string[];
}

export interface TechStack {
  languages: string[];
  frameworks: string[];
  libraries: string[];
}

/** The consistent JSON shape every format returns. */
export interface StructuredAnalysis {
  summary: string;
  architecture: Architecture;
  key_files: string[];
  security: SecuritySummary;
  tech_stack: TechStack;
  recommendations: string[];
}

/** Which model produced a structured section, and when. */
export interface StructuredSection {
  data: StructuredAnalysis;
  model?: string;
  generatedAt: number;
  /** True when the model returned prose and we salvaged a partial structure. */
  degraded?: boolean;
}

/** A node in the inferred module dependency graph. */
export interface ModuleGraphNode {
  path: string;
  isDir: boolean;
  fanIn: number;
  fanOut: number;
  importedBy: string[];
  imports: string[];
  score: number;
  entry: boolean;
}

/** Why a file was shortlisted for the model prompt. */
export interface KeyFile {
  path: string;
  score: number;
  reasons: string[];
  loc?: number;
  bytes?: number;
}

/** Static Android manifest summary extracted from the binary XML string pool. */
export interface ApkMeta {
  packageName?: string;
  versionName?: string;
  activities: string[];
  services: string[];
  receivers: string[];
  providers: string[];
  permissions: string[];
  riskyPermissions: string[];
  sdkHints: string[];
  abis: string[];
  dexFiles: string[];
  nativeLibs: number;
}

/** Portable Executable summary — inspection only, no disassembly. */
export interface PeSummary {
  machine?: string;
  subsystem?: string;
  timestamp?: string;
  entryPoint?: string;
  imageBase?: string;
  isDotNet: boolean;
  isUPX: boolean;
  sections: Array<{ name: string; size: number; flags: string[] }>;
  imports: string[];
  markers: string[];
  fileSize: number;
}

/**
 * Model provider selection.
 *
 * Deliberately an open string rather than a closed union: the provider list
 * lives in `lib/providers/registry.ts` so a provider can be added in one place.
 * A closed union here meant every new provider required a type change in this
 * file too, and the settings UI drifted two providers behind the client.
 */
export type ProviderId = string;

export interface ProjectAnalysis {
  id: string;
  name: string;
  kind: SourceKind;
  label: string;
  importedAt: number;
  fileCount: number;
  totalSize: number;
  notes: string[];
  sourceMeta?: Record<string, string>;
  flat: FileEntry[];
  tree: TreeNode[];
  languages: LangInfo[];
  frameworks: FrameworkInfo[];
  manifests: string[];
  deps: Dependency[];
  depSummary: DepSummary;
  entryPoints: string[];
  buildSystems: string[];
  configFiles: string[];
  readmePreview?: string;
  security: SecurityFinding[];
  scanStats: { filesScanned: number; bytesScanned: number };
  architecture: AiSection | null;
  quality: AiSection | null;
  readme: AiSection | null;
  /** AI-authored Mermaid architecture diagram (optional, generated on demand). */
  diagram?: AiSection | null;
  // --- Task 4 additions. All optional so previously saved history still loads.
  keyFiles?: KeyFile[];
  moduleGraph?: ModuleGraphNode[];
  deep?: StructuredSection | null;
  apkMeta?: ApkMeta;
  peMeta?: PeSummary;
  strings?: string[];
  /** Suggested questions generated for this specific project (Task 5). */
  suggestions?: string[];
}

export interface Settings {
  provider: ProviderId;
  apiKey: string;
  model: string;
  /** Base URL for Ollama, or an override for any OpenAI-compatible provider. */
  ollamaUrl: string;
  /** Per-provider base URL overrides, keyed by provider id. */
  baseUrls?: Record<string, string>;
  /** When true the user's own key is used. */
  byokEnabled?: boolean;
  /** Per-provider key storage so switching providers does not lose a key. */
  keys?: Partial<Record<ProviderId, string>>;
}

export interface Progress {
  pct: number;
  label: string;
}

export interface ChatMsg {
  role: "user" | "assistant" | "system";
  content: string;
}

export type Tab =
  | "overview"
  | "architecture"
  | "dependencies"
  | "map"
  | "diagram"
  | "security"
  | "quality"
  | "vulns"
  | "compare"
  | "file";
