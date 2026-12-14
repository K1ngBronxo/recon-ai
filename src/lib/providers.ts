// File providers: every import source (local folder, ZIP, GitHub, APK, EXE)
// exposes the same Provider contract so the scanner stays source-agnostic.
// Everything runs entirely in the browser — no native shell required.
import { unzipSync, strFromU8 } from "fflate";
import type { ApkMeta, FileEntry, PeSummary, SourceKind } from "./types";

export interface Provider {
  kind: SourceKind;
  name: string;
  label: string;
  notes: string[];
  meta?: Record<string, string>;
  load: (onStep?: (label: string) => void) => Promise<FileEntry[]>;
  readText: (path: string) => Promise<string | null>;
  /**
   * Structured, format-specific facts. Present only on binary providers.
   *
   * These exist so the AI digest can carry real manifest / header data instead
   * of only a file tree. Both are computed lazily from bytes already in memory
   * and never leave the browser on their own.
   */
  apkMeta?: () => ApkMeta;
  peMeta?: () => PeSummary;
  /** A small, filtered sample of human-readable strings from the binary. */
  strings?: () => string[];
  /**
   * Live counters for a provider that has to pull files over the network.
   *
   * Present only on GitHub. The scan pipeline walks its candidate lists with
   * `await` inside a `for` loop, so without a counter the progress bar parks on
   * the stage number for the whole download and the import looks hung. Returns
   * null when there is nothing to report.
   */
  downloadProgress?: () => { done: number; total: number } | null;
}

// ---------------------------------------------------------------------------
// Path / content helpers
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  "target",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  ".tox",
  ".cache",
  ".mypy_cache",
  ".pytest_cache",
  ".gradle",
  "bower_components",
  "vendor",
  "Pods",
  "DerivedData",
  ".dart_tool",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".hg",
  ".svn",
  ".idea",
  ".terraform",
  ".yarn",
  ".turbo",
]);

const TEXT_EXTS = new Set([
  ".txt", ".md", ".markdown", ".json", ".json5", ".jsonc", ".ts", ".tsx", ".mts",
  ".js", ".jsx", ".mjs", ".cjs", ".py", ".pyi", ".go", ".rs", ".c", ".h", ".cpp",
  ".cc", ".cxx", ".hpp", ".cs", ".java", ".kt", ".kts", ".swift", ".dart", ".php",
  ".rb", ".erb", ".yml", ".yaml", ".toml", ".ini", ".cfg", ".conf", ".sh", ".bash",
  ".zsh", ".ps1", ".bat", ".cmd", ".html", ".htm", ".css", ".scss", ".less", ".xml",
  ".svg", ".gradle", ".properties", ".env", ".lock", ".vue", ".svelte", ".sql",
  ".graphql", ".gql", ".proto", ".plist", ".eslintrc", ".prettierrc", ".babelrc",
  ".editorconfig", ".npmrc", ".pem", ".crt", ".log", ".csv", ".tsv", ".csproj",
  ".sln", ".xaml", ".tf", ".tfvars", ".mk", ".cmake", ".ipynb", ".sol", ".jl",
  ".scala", ".ex", ".exs", ".hs", ".clj", ".zig", ".nim", ".lua", ".pl", ".r",
  ".dockerfile", ".lockb", ".hbs", ".ejs", ".twig", ".astro", ".liquid", ".rss",
]);

const TEXT_BASENAMES = new Set([
  "Dockerfile", "Makefile", "README", "LICENSE", "Gemfile", "Procfile",
  "Vagrantfile", "Rakefile", "Jenkinsfile", "Containerfile", "Gopkg.lock",
]);

export function isTextPath(path: string): boolean {
  const base = path.split("/").pop() ?? "";
  if (TEXT_BASENAMES.has(base)) return true;
  const dot = base.lastIndexOf(".");
  if (dot > 0) return TEXT_EXTS.has(base.slice(dot).toLowerCase());
  return base.startsWith(".");
}

export function bytesToText(bytes: Uint8Array): string | null {
  const sample = bytes.subarray(0, Math.min(bytes.length, 8192));
  for (const b of sample) if (b === 0) return null;
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

const MAX_FILES = 50000;

function memoRead(readText: (p: string) => Promise<string | null>) {
  const cache = new Map<string, string | null>();
  return async (path: string): Promise<string | null> => {
    if (cache.has(path)) return cache.get(path)!;
    const v = await readText(path).catch(() => null);
    cache.set(path, v);
    return v;
  };
}

// ---------------------------------------------------------------------------
// Browser: File System Access API (used in the webview / Chrome preview)
// ---------------------------------------------------------------------------

export async function filesFromHandle(
  handle: FileSystemDirectoryHandle,
  limit = MAX_FILES
): Promise<FileEntry[]> {
  const out: FileEntry[] = [];
  let count = 0;
  async function walk(dir: FileSystemDirectoryHandle, prefix: string) {
    for await (const [name, child] of (dir as any).entries()) {
      if (count >= limit) return;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (child.kind === "directory") {
        if (SKIP_DIRS.has(name)) continue;
        out.push({ path: rel, isDir: true, size: 0 });
        await walk(child, rel);
      } else {
        let size = 0;
        try {
          size = (await child.getFile()).size;
        } catch {
          /* permission or IO error */
        }
        out.push({ path: rel, isDir: false, size });
        count++;
      }
    }
  }
  await walk(handle, "");
  return out;
}

export function browserFolderProvider(handle: FileSystemDirectoryHandle): Provider {
  return {
    kind: "folder",
    name: handle.name,
    label: "Local folder",
    notes: [
      "Scanned through the browser File System Access API.",
      "node_modules, build output, .git and other noise directories are skipped.",
    ],
    async load(onStep) {
      onStep?.("Reading folder…");
      return filesFromHandle(handle);
    },
    readText: (() => {
      const cache = new Map<string, string | null>();
      return async (path: string) => {
        if (cache.has(path)) return cache.get(path)!;
        let value: string | null = null;
        // The directory walk is inside the try as well as the file read: a
        // handle goes stale if the folder is moved or renamed while the tab is
        // open, and `getDirectoryHandle` then rejects. Left outside, that
        // rejection escaped to the caller and left the file pane spinning.
        try {
          const parts = path.split("/");
          let h: FileSystemDirectoryHandle | FileSystemFileHandle = handle;
          for (const p of parts.slice(0, -1)) h = await (h as FileSystemDirectoryHandle).getDirectoryHandle(p);
          const file = await (h as FileSystemDirectoryHandle).getFileHandle(parts[parts.length - 1]);
          const bytes = new Uint8Array(await (await file.getFile()).arrayBuffer());
          value = bytesToText(bytes);
        } catch {
          value = null;
        }
        cache.set(path, value);
        return value;
      };
    })(),
  };
}

// ---------------------------------------------------------------------------
// ZIP archive
// ---------------------------------------------------------------------------

export function zipProvider(bytes: Uint8Array, name: string, kind: SourceKind): Provider {
  let zipped: Record<string, Uint8Array> | null = null;
  return {
    kind,
    name,
    label: kind === "apk" ? "Android APK" : kind === "exe" ? "Windows executable" : "ZIP archive",
    notes: ["Extracted archive — binary entries are listed but not decoded."],
    load(onStep) {
      onStep?.("Extracting archive…");
      // The decompression is deferred a tick so the dialog can paint its
      // progress state first — but that also means a throw here happens inside a
      // timer callback, where nothing can catch it. Without the try/catch a
      // malformed archive (a truncated download, a renamed .zip) threw into the
      // void and this promise never settled: the dialog sat on "Extracting
      // archive…" with no way forward and no error to report.
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          try {
            zipped = Object.fromEntries(Object.entries(unzipSync(bytes)).map(([k, v]) => [k.replace(/\\/g, "/"), v])); // Windows zips use backslashes
            const files: FileEntry[] = Object.keys(zipped)
              .filter((p) => !p.endsWith("/"))
              .map((p) => ({ path: p, isDir: false, size: zipped![p].length }));
            resolve(files);
          } catch (e) {
            reject(new Error(`This archive could not be read: ${e instanceof Error ? e.message : String(e)}`));
          }
        }, 10);
      });
    },
    readText: memoRead(async (path: string) => {
      const b = zipped?.[path];
      if (!b) return null;
      return bytesToText(b);
    }),
  };
}

// ---------------------------------------------------------------------------
// GitHub repository
// ---------------------------------------------------------------------------

async function ghJson(url: string): Promise<any> {
  const res = await fetch(url, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "RECON-AI" },
  });
  if (!res.ok) {
    let msg = `GitHub API error ${res.status}`;
    try {
      const j = await res.json();
      if (j?.message) msg = j.message;
    } catch {
      /* keep default */
    }
    throw new Error(msg);
  }
  return res.json();
}

export function normalizeRepo(input: string): string {
  let s = input.trim();
  s = s.replace(/^https?:\/\/(www\.)?github\.com\//i, "");
  s = s.replace(/\.git$/i, "");
  return s.replace(/\/+$/, "");
}

/**
 * How many `raw.githubusercontent.com` requests a GitHub import keeps in
 * flight at once.
 *
 * WHY THIS EXISTS
 * Every file read used to be its own sequential round trip, because the scan
 * pipeline walks its candidate lists with `await` inside a `for` loop. A repo
 * the size of `expressjs/express` therefore cost ~200 sequential requests and
 * the better part of a minute of wall time, with the progress bar parked on
 * "Running security scan…" from the second it started. Warming the tree through
 * a pool turns that into a handful of round-trip waves; the scan then reads from
 * cache and the remaining work is pure CPU.
 *
 * 12 is deliberately modest: it is fast enough to hide latency and slow enough
 * that GitHub's CDN does not start refusing the burst.
 */
const GH_CONCURRENCY = 12;

/**
 * How far ahead of the scan the warm-up is allowed to run.
 *
 * These are sized against the scanner's own ceilings rather than picked round:
 * `runSecurityScan` reads at most 400 text files and `rankKeyFiles` at most 600
 * source files, so the union it can ever ask for is a little over 1000. A cap
 * below that is worse than useless — the scan simply falls off the end of the
 * queue and goes back to fetching one file at a time, which is exactly the
 * behaviour the pool exists to remove. (`facebook/react` ran past a 900-file
 * cap and spent two further minutes fetching the tail serially.)
 */
const GH_MAX_PREFETCH_FILES = 1200;
/** Safety valve for pathological repos; the file cap normally binds first. */
const GH_MAX_PREFETCH_BYTES = 160 * 1024 * 1024;
/** Matches the scanner's own per-file ceiling, so nothing is warmed uselessly. */
const GH_MAX_FILE_BYTES = 400 * 1024;

const GH_MANIFESTS = new Set([
  "package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
  "requirements.txt", "pyproject.toml", "setup.py", "setup.cfg", "Pipfile",
  "Cargo.toml", "Cargo.lock", "go.mod", "go.sum", "pom.xml", "build.gradle",
  "build.gradle.kts", "settings.gradle", "composer.json", "composer.lock",
  "Gemfile", "Gemfile.lock", "pubspec.yaml", "pubspec.lock", "packages.config",
  "Directory.Packages.props", "mix.exs", "Podfile", "Package.swift",
]);

/**
 * Warm-up order.
 *
 * Manifests and README are pulled first because the dependency and detection
 * stages run early and would otherwise stall behind speculative work. The rest
 * keeps the tree's own order — that is the order `rankKeyFiles` reads in, and it
 * is close to the alphabetical order the security scan uses.
 */
function ghPriority(path: string): number {
  const base = path.split("/").pop() ?? "";
  if (GH_MANIFESTS.has(base)) return 0;
  if (/^(readme|license|licence|copying|changelog|notice|contributing)(\.|$)/i.test(base)) return 1;
  return 2;
}

export async function githubProvider(repoInput: string): Promise<Provider> {
  const repo = normalizeRepo(repoInput);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new Error("Invalid GitHub repository. Use format owner/repo or a full URL.");
  }
  const info = await ghJson(`https://api.github.com/repos/${repo}`);
  const branch = info?.default_branch ?? "HEAD";
  const tree = await ghJson(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`);
  const blobs: any[] = (tree.tree ?? []).filter((t: any) => t.type === "blob");
  if (!blobs.length) {
    throw new Error("No files found — the repository or branch may be empty or private.");
  }
  const files: FileEntry[] = blobs.map((t: any) => ({
    path: t.path,
    isDir: false,
    size: t.size ?? 0,
  }));

  // --- Download scheduler -------------------------------------------------
  //
  // `readText` is called one path at a time by the pipeline, so the only way to
  // get concurrency is to start work before it is asked for. The scheduler below
  // owns every request: the warm-up seeds it with the whole readable tree, and a
  // read either finds its file already in flight or is pushed to the front of the
  // backlog so the pipeline never waits behind speculative work.
  //
  // Both halves matter. An earlier version fetched anything outside the warm-up
  // window directly, which quietly reintroduced one-request-at-a-time for the
  // tail of a large repo.
  const backlog: string[] = [];
  const jobs = new Map<string, { promise: Promise<string | null>; resolve: (v: string | null) => void }>();
  let cursor = 0;
  let running = 0;
  let completed = 0;

  const download = async (path: string): Promise<string | null> => {
    const url = `https://raw.githubusercontent.com/${repo}/${branch}/${path}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { headers: { "User-Agent": "RECON-AI" } });
        // A burst this size can trip the CDN's throttle; back off once rather
        // than silently reporting the file as missing and skewing the scan.
        if (res.status === 429 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 500 + Math.random() * 500));
          continue;
        }
        if (!res.ok) return null;
        const text = await res.text();
        return text.length > 1_500_000 ? text.slice(0, 1_500_000) : text;
      } catch {
        if (attempt === 0) continue;
        return null;
      }
    }
    return null;
  };

  const drain = (): void => {
    while (running < GH_CONCURRENCY && cursor < backlog.length) {
      const path = backlog[cursor++];
      const job = jobs.get(path);
      if (!job) continue;
      running++;
      void download(path)
        .then((text) => job.resolve(text))
        .finally(() => {
          completed++;
          running--;
          drain();
        });
    }
  };

  /** Queue `path` (unless it is already known) and resolve with its contents. */
  const enqueue = (path: string, urgent = false): Promise<string | null> => {
    const existing = jobs.get(path);
    if (existing) return existing.promise;
    let resolve!: (v: string | null) => void;
    const promise = new Promise<string | null>((r) => {
      resolve = r;
    });
    jobs.set(path, { promise, resolve });
    if (urgent) backlog.splice(cursor, 0, path);
    else backlog.push(path);
    drain();
    return promise;
  };

  // Seed the backlog. The cap is sized so the scan never runs off the end of it
  // (see GH_MAX_PREFETCH_FILES).
  {
    let planned = 0;
    const candidates = files
      .filter((f) => isTextPath(f.path) && f.size > 0 && f.size <= GH_MAX_FILE_BYTES)
      .sort((a, b) => ghPriority(a.path) - ghPriority(b.path));
    let seeded = 0;
    for (const f of candidates) {
      if (seeded >= GH_MAX_PREFETCH_FILES) break;
      if (planned + f.size > GH_MAX_PREFETCH_BYTES) continue;
      planned += f.size;
      seeded++;
      void enqueue(f.path);
    }
  }

  const notes: string[] = ["Fetched via the GitHub API (metadata only, no commit history)."];
  if (tree.truncated) notes.push("Repository tree was truncated by the GitHub API — the listing is incomplete.");

  const readText = memoRead((path: string) => enqueue(path, true));

  return {
    kind: "github",
    name: repo,
    label: `GitHub (${branch})`,
    notes,
    meta: {
      Repository: repo,
      Branch: branch,
      "Default branch": info?.default_branch ?? "unknown",
      Description: info?.description ?? "—",
      Stars: info?.stargazers_count != null ? String(info.stargazers_count) : "—",
      "Open issues": info?.open_issues_count != null ? String(info.open_issues_count) : "—",
      License: info?.license?.spdx_id ?? "—",
    },
    async load(onStep) {
      onStep?.(`Fetching ${jobs.size} files…`);
      return files;
    },
    readText,
    downloadProgress: () => (jobs.size ? { done: completed, total: jobs.size } : null),
  };
}

// ---------------------------------------------------------------------------
// APK: ZIP + binary AndroidManifest.xml string-pool extraction
// ---------------------------------------------------------------------------

export function parseBinaryXmlStrings(bytes: Uint8Array): string[] {
  const out: string[] = [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;
  while (off + 8 <= bytes.length) {
    const type = dv.getUint16(off, true);
    const chunkSize = dv.getUint32(off + 4, true);
    if (chunkSize < 8 || off + chunkSize > bytes.length) break;
    if (type === 0x0001) {
      // RES_STRING_POOL_TYPE
      try {
        const stringCount = dv.getUint32(off + 8, true);
        const flags = dv.getUint32(off + 16, true);
        const stringsStart = dv.getUint32(off + 20, true);
        const isUtf8 = (flags & 0x100) !== 0;
        for (let i = 0; i < stringCount && i < 20000; i++) {
          const strOff = dv.getUint32(off + 28 + i * 4, true);
          const p = off + stringsStart + strOff;
          if (p < 0 || p + 1 > bytes.length) continue;
          if (isUtf8) {
            let len = bytes[p];
            let q = p + 1;
            if (len & 0x80) {
              len = ((len & 0x7f) << 8) | bytes[q];
              q += 1;
            }
            if (q + len <= bytes.length) {
              out.push(new TextDecoder("utf-8").decode(bytes.subarray(q, q + len)));
            }
          } else {
            if (p + 2 > bytes.length) continue;
            let len = dv.getUint16(p, true);
            let q = p + 2;
            if (len & 0x8000) {
              len = ((len & 0x7fff) << 16) | dv.getUint16(q, true);
              q += 2;
            }
            if (q + len * 2 <= bytes.length) {
              out.push(
                new TextDecoder("utf-16le").decode(bytes.subarray(q, q + len * 2))
              );
            }
          }
        }
      } catch {
        /* malformed pool — stop parsing */
        break;
      }
    }
    off += chunkSize;
  }
  return out;
}

/** Permissions that materially widen the attack surface when granted. */
const RISKY_PERMISSIONS = new Set([
  "android.permission.READ_SMS",
  "android.permission.RECEIVE_SMS",
  "android.permission.SEND_SMS",
  "android.permission.READ_CALL_LOG",
  "android.permission.WRITE_CALL_LOG",
  "android.permission.CALL_PHONE",
  "android.permission.READ_CONTACTS",
  "android.permission.WRITE_CONTACTS",
  "android.permission.RECORD_AUDIO",
  "android.permission.CAMERA",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.READ_PHONE_STATE",
  "android.permission.READ_PHONE_NUMBERS",
  "android.permission.PROCESS_OUTGOING_CALLS",
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.WRITE_SETTINGS",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.QUERY_ALL_PACKAGES",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.BODY_SENSORS",
  "android.permission.GET_ACCOUNTS",
  "android.permission.USE_BIOMETRIC",
  "android.permission.FOREGROUND_SERVICE",
]);

/**
 * Package prefixes that identify well-known third-party SDKs.
 *
 * Presence is inferred from the manifest string pool, so these are hints, not
 * proof — a string can appear without the SDK being active.
 */
const SDK_PREFIXES: Array<[string, string]> = [
  ["com.google.firebase", "Firebase"],
  ["com.google.android.gms", "Google Play Services"],
  ["com.google.android.material", "Material Components"],
  ["com.facebook.", "Facebook SDK"],
  ["com.applovin", "AppLovin"],
  ["com.unity3d", "Unity"],
  ["com.adjust.sdk", "Adjust"],
  ["com.appsflyer", "AppsFlyer"],
  ["com.amplitude", "Amplitude"],
  ["com.mixpanel", "Mixpanel"],
  ["com.segment.", "Segment"],
  ["com.onesignal", "OneSignal"],
  ["io.branch.", "Branch"],
  ["io.sentry", "Sentry"],
  ["com.braze", "Braze"],
  ["com.stripe", "Stripe"],
  ["com.braintreepayments", "Braintree"],
  ["com.paypal", "PayPal"],
  ["com.revenuecat", "RevenueCat"],
  ["com.squareup", "Square (OkHttp/Retrofit)"],
  ["okhttp3", "OkHttp"],
  ["io.reactivex", "RxJava"],
  ["com.crashlytics", "Crashlytics"],
  ["com.newrelic", "New Relic"],
  ["com.datadog", "Datadog"],
  ["com.mapbox", "Mapbox"],
  ["com.google.maps", "Google Maps"],
  ["com.flurry", "Flurry"],
  ["com.ironsource", "ironSource"],
  ["com.bytedance", "ByteDance (Pangle)"],
  ["com.tiktok", "TikTok SDK"],
];

/** Bare hosts and full URLs, as they appear in an APK string pool. */
const URLISH =
  /^(https?:\/\/[^\s"'<>]{4,}|[a-z0-9-]+(\.[a-z0-9-]+)+\.(com|net|org|io|co|dev|app|cn|ru|xyz|info|me|tv)(\/[^\s"'<>]*)?)$/i;

const EMPTY_APK_META: ApkMeta = {
  activities: [],
  services: [],
  receivers: [],
  providers: [],
  permissions: [],
  riskyPermissions: [],
  sdkHints: [],
  abis: [],
  dexFiles: [],
  nativeLibs: 0,
};

export function apkProvider(bytes: Uint8Array, name: string): Provider {
  let zipped: Record<string, Uint8Array> | null = null;
  let structured: ApkMeta | null = null;
  const STRINGS_CACHE: { strings: string[]; ok: boolean } = { strings: [], ok: false };

  /** String pool of the binary AndroidManifest, extracted once. */
  const manifestStrings = (): string[] => {
    if (!zipped) return [];
    if (!STRINGS_CACHE.ok) {
      const man = zipped["AndroidManifest.xml"];
      if (man) STRINGS_CACHE.strings = parseBinaryXmlStrings(man);
      STRINGS_CACHE.ok = true;
    }
    return STRINGS_CACHE.strings;
  };

  const buildStructured = (): ApkMeta => {
    if (structured) return structured;
    if (!zipped) return EMPTY_APK_META;

    const s = manifestStrings();
    const pkg = s.find(
      (x) =>
        /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]{2,}){1,4}$/.test(x) &&
        !/^(http|https|android|apk|com\.android)$/.test(x)
    );
    const version = s.find((x) => /^\d+\.\d+(\.\d+)?$/.test(x));
    const permissions = [...new Set(s.filter((x) => x.startsWith("android.permission.")))].sort();

    const abis = new Set<string>();
    const dexFiles: string[] = [];
    let nativeLibs = 0;
    for (const p of Object.keys(zipped)) {
      if (p.startsWith("lib/")) {
        const abi = p.split("/")[1];
        if (abi) abis.add(abi);
        nativeLibs++;
      }
      if (p.endsWith(".dex")) dexFiles.push(p);
    }

    const hay = s.join("\n");
    const sdkHints = SDK_PREFIXES.filter(([prefix]) => hay.includes(prefix)).map(([, label]) => label);

    structured = {
      packageName: pkg,
      versionName: version,
      // The binary XML string pool carries no component-type information, so
      // activities/services/receivers cannot be attributed reliably. Reporting
      // guesses here would be fabrication, so we leave them empty and let the
      // digest describe only what was actually proved.
      activities: [],
      services: [],
      receivers: [],
      providers: [],
      permissions,
      riskyPermissions: permissions.filter((p) => RISKY_PERMISSIONS.has(p)),
      sdkHints: [...new Set(sdkHints)].sort(),
      abis: [...abis].sort(),
      dexFiles: dexFiles.sort(),
      nativeLibs,
    };
    return structured;
  };

  const derive = (): Record<string, string> => {
    if (!zipped) return {};
    const m = buildStructured();
    const perms = m.permissions;
    return {
      "File name": name,
      "Package (heuristic)": m.packageName ?? "not reliably extractable",
      "Version candidate": m.versionName ?? "—",
      Permissions: perms.length
        ? perms.slice(0, 8).join(", ") + (perms.length > 8 ? ` +${perms.length - 8} more` : "")
        : "none found",
      "Risky permissions": m.riskyPermissions.length
        ? m.riskyPermissions.join(", ")
        : "none from the well-known risky set",
      "Third-party SDKs (heuristic)": m.sdkHints.length ? m.sdkHints.join(", ") : "none detected",
      "Native ABIs": m.abis.join(", ") || "none",
      "Native libraries": String(m.nativeLibs),
      "DEX files": m.dexFiles.join(", ") || "none found",
      "Total files": String(Object.keys(zipped).length),
    };
  };

  const metaText = (): string => {
    const m = derive();
    const s = buildStructured();
    const lines: string[] = [
      "# APK static metadata (heuristic)",
      "",
      "This is a static, non-invasive inspection of the archive structure and",
      "string pool. No bytecode is executed and no protections are bypassed.",
      "",
      "| Field | Value |",
      "| --- | --- |",
    ];
    for (const [k, v] of Object.entries(m)) lines.push(`| ${k} | ${v.replace(/\|/g, "\\|")} |`);
    lines.push(
      "",
      "## Declared permissions",
      s.permissions.length ? s.permissions.map((p) => `- \`${p}\``).join("\n") : "- none found",
      "",
      "## Notes",
      "- Package/version extraction from binary XML is heuristic; treat as a hint, not a fact.",
      "- Native libraries are listed, not reversed.",
      "- Component types (activity/service/receiver) are not attributed; the string pool does not carry that information."
    );
    return lines.join("\n");
  };

  return {
    kind: "apk",
    name,
    label: "Android APK (static)",
    notes: [
      "APK inspected statically in your browser (ZIP structure + AndroidManifest string pool).",
      "No execution, no decompilation of protected code, no protection bypass.",
    ],
    get meta() {
      return derive();
    },
    apkMeta: buildStructured,
    strings() {
      const s = manifestStrings();
      return [...new Set(s.filter((x) => URLISH.test(x)))].slice(0, 40);
    },
    load(onStep) {
      onStep?.("Extracting APK…");
      return new Promise((resolve) => {
        setTimeout(() => {
          zipped = unzipSync(bytes);
          const files: FileEntry[] = [
            { path: "[apk-metadata].md", isDir: false, size: 0 },
            ...Object.keys(zipped)
              .filter((p) => !p.endsWith("/"))
              .map((p) => ({ path: p, isDir: false, size: zipped![p].length })),
          ];
          resolve(files);
        }, 10);
      });
    },
    readText: memoRead(async (path: string) => {
      if (path === "[apk-metadata].md") return metaText();
      const b = zipped?.[path];
      if (!b) return null;
      return bytesToText(b);
    }),
  };
}

// ---------------------------------------------------------------------------
// EXE: Portable Executable header parsing (metadata only)
// ---------------------------------------------------------------------------

export interface PeMeta {
  machine: string;
  machineHex: string;
  timestamp: string;
  subsystem: string;
  characteristics: string[];
  sections: Array<{ name: string; size: number; flags: string[] }>;
  isDotNet: boolean;
  isUPX: boolean;
  entryPoint: string;
  imageBase: string;
  detectedMarkers: string[];
  /** DLL names from the import directory. Empty when the table is absent. */
  imports: string[];
  fileSize: number;
}

const MACHINES: Record<number, string> = {
  0x014c: "x86 (32-bit)",
  0x8664: "x64 (64-bit)",
  0xaa64: "ARM64",
  0x01c4: "ARMv7 (32-bit)",
  0x01a2: "ARMv6",
  0x5032: "RISC-V 32-bit",
  0x5064: "RISC-V 64-bit",
  0x5128: "RISC-V 128-bit",
  0x0200: "Itanium",
  0x01f0: "PowerPC",
  0x01c0: "ARM Thumb",
};

const SUBSYSTEMS: Record<number, string> = {
  1: "Native",
  2: "Windows GUI",
  3: "Windows Console",
  7: "POSIX",
  9: "Windows CE",
  10: "EFI",
};

const SECTION_FLAGS: Array<[number, string]> = [
  [0x00000020, "CODE"],
  [0x40000000, "READ"],
  [0x80000000, "WRITE"],
  [0x20000000, "EXECUTE"],
  [0x00000080, "INITIALIZED_DATA"],
  [0x00000040, "UNINITIALIZED_DATA"],
];

/** Map an RVA onto a file offset using the section table. */
function rvaToOffset(
  rva: number,
  secs: Array<{ va: number; vsize: number; ptr: number }>
): number | null {
  for (const s of secs) {
    if (rva >= s.va && rva < s.va + Math.max(s.vsize, 1)) return s.ptr + (rva - s.va);
  }
  return null;
}

/**
 * Walk the PE import directory and return the linked DLL names.
 *
 * This is header walking only: we follow the descriptor array and read the
 * NUL-terminated name strings. No code is read, mapped or executed.
 */
function readPeImports(
  bytes: Uint8Array,
  dv: DataView,
  dd: number,
  secs: Array<{ va: number; vsize: number; ptr: number }>
): string[] {
  if (dd + 2 * 8 > bytes.length) return [];
  const rva = dv.getUint32(dd + 1 * 8, true);
  const size = dv.getUint32(dd + 1 * 8 + 4, true);
  if (!rva || !size) return [];
  const base = rvaToOffset(rva, secs);
  if (base === null) return [];

  const dec = new TextDecoder("ascii");
  const names = new Set<string>();
  // IMAGE_IMPORT_DESCRIPTOR is 20 bytes and the array is NUL-terminated.
  for (let i = 0; i < 512; i++) {
    const off = base + i * 20;
    if (off + 20 > bytes.length) break;
    const origThunk = dv.getUint32(off, true);
    const nameRva = dv.getUint32(off + 12, true);
    const firstThunk = dv.getUint32(off + 16, true);
    if (!origThunk && !nameRva && !firstThunk) break;
    const nOff = rvaToOffset(nameRva, secs);
    if (nOff === null) continue;
    let end = nOff;
    while (end < bytes.length && bytes[end] !== 0 && end - nOff < 256) end++;
    const dll = dec.decode(bytes.subarray(nOff, end)).trim();
    if (dll) names.add(dll);
    if (names.size >= 64) break;
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/**
 * Pull a small, filtered sample of readable strings out of a binary.
 *
 * Deliberately conservative: keep printable ASCII runs, drop obvious noise
 * (padding, pure hex, single-character runs), then rank the survivors so the
 * sample leans towards URLs, runtime names and error text. This is a triage
 * aid, not a replacement for `strings(1)`.
 */
export function notableStrings(bytes: Uint8Array, limit = 60): string[] {
  const scan = bytes.subarray(0, Math.min(bytes.length, 4 * 1024 * 1024));
  const text = new TextDecoder("latin1", { fatal: false }).decode(scan);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(/[\x20-\x7e]{6,}/g)) {
    const s = m[0].trim();
    if (s.length < 6 || s.length > 200) continue;
    if (seen.has(s)) continue;
    if (/^(.)\1+$/.test(s)) continue;
    if (/^[0-9a-fA-F]+$/.test(s) && s.length > 12) continue;
    if (!/[a-zA-Z]{3}/.test(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= limit * 6) break;
  }
  const SIGNAL =
    /(https?:\/\/|\.dll|\.exe|\.net|\.com|\.org|\.io|error|failed|invalid|version|python|node|electron|go1\.|rustc|UPX|Copyright)/i;
  out.sort(
    (a, b) => Number(SIGNAL.test(b)) - Number(SIGNAL.test(a)) || b.length - a.length
  );
  return out.slice(0, limit);
}

export function parsePe(bytes: Uint8Array): PeMeta {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const meta: PeMeta = {
    machine: "unknown",
    machineHex: "",
    timestamp: "unknown",
    subsystem: "unknown",
    characteristics: [],
    sections: [],
    isDotNet: false,
    isUPX: false,
    entryPoint: "",
    imageBase: "",
    detectedMarkers: [],
    imports: [],
    fileSize: bytes.length,
  };
  if (bytes.length < 0x40 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
    meta.detectedMarkers.push("Not a PE file (missing MZ header)");
    return meta;
  }
  let peOff = dv.getUint32(0x3c, true);
  if (peOff + 24 > bytes.length || bytes[peOff] !== 0x50 || bytes[peOff + 1] !== 0x45) {
    meta.detectedMarkers.push("PE signature not found");
    return meta;
  }
  try {
    const machine = dv.getUint16(peOff + 4, true);
    const numSections = dv.getUint16(peOff + 6, true);
    const timestamp = dv.getUint32(peOff + 8, true);
    const sizeOfOpt = dv.getUint16(peOff + 20, true);
    const opt = peOff + 24;
    const magic = dv.getUint16(opt, true);
    const isPe32Plus = magic === 0x20b;
    meta.machine = MACHINES[machine] ?? `0x${machine.toString(16).toUpperCase()}`;
    meta.machineHex = `0x${machine.toString(16).toUpperCase()}`;
    meta.timestamp = timestamp
      ? new Date(timestamp * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC"
      : "unknown";
    meta.subsystem = SUBSYSTEMS[dv.getUint16(opt + 68, true)] ?? "unknown";
    const imageBase = isPe32Plus ? dv.getBigUint64(opt + 24, true) : BigInt(dv.getUint32(opt + 28, true));
    meta.imageBase = `0x${imageBase.toString(16).toUpperCase()}`;
    const entry = isPe32Plus ? dv.getUint32(opt + 16, true) : dv.getUint32(opt + 16, true);
    meta.entryPoint = `0x${entry.toString(16).toUpperCase()}`;
    // CLI (managed .NET) data directory index 14.
    // Data directories start at opt+96 for PE32, but at opt+112 for PE32+
    // (8-byte ImageBase shifts everything after BaseOfCode).
    const dd = opt + (isPe32Plus ? 112 : 96);
    if (dd + 15 * 8 + 8 <= bytes.length) {
      const cliRva = dv.getUint32(dd + 14 * 8, true);
      const cliSize = dv.getUint32(dd + 14 * 8 + 4, true);
      meta.isDotNet = cliRva !== 0 && cliSize > 0;
    }
    const secTab = opt + sizeOfOpt;
    const secMap: Array<{ va: number; vsize: number; ptr: number }> = [];
    for (let i = 0; i < numSections && i < 96; i++) {
      const base = secTab + i * 40;
      if (base + 40 > bytes.length) break;
      const name = new TextDecoder("ascii")
        .decode(bytes.subarray(base, base + 8))
        .replace(/\0+$/, "")
        .trim();
      const vsize = dv.getUint32(base + 8, true);
      const va = dv.getUint32(base + 12, true);
      const rawSize = dv.getUint32(base + 16, true);
      const ptr = dv.getUint32(base + 20, true);
      const chars = dv.getUint32(base + 36, true);
      const flags = SECTION_FLAGS.filter(([f]) => (chars & f) === f).map(([, l]) => l);
      meta.sections.push({ name: name || `section${i}`, size: rawSize, flags });
      secMap.push({ va, vsize, ptr });
      if (name.toUpperCase().startsWith("UPX")) meta.isUPX = true;
    }

    // Import directory (data directory index 1). Walking this gives the list of
    // DLLs the executable links against. We read only the name strings — no
    // code, no export table, no disassembly.
    meta.imports = readPeImports(bytes, dv, dd, secMap);
  } catch {
    meta.detectedMarkers.push("Partial header parse (truncated file)");
  }
  // Lightweight marker scan over the first 2 MB
  const scan = bytes.subarray(0, Math.min(bytes.length, 2 * 1024 * 1024));
  const hay = new TextDecoder("latin1", { fatal: false }).decode(scan);
  const markers: Array<[RegExp, string]> = [
    [/Go build ID/i, "Go (golang)"],
    [/rust_eh_personality|__rust_alloc/i, "Rust"],
    [/Electron/i, "Electron"],
    [/node_modules[\\/]/i, "Node.js/Electron"],
    [/mscoree\.dll/i, ".NET runtime"],
    [/Nuitka/i, "Python (Nuitka)"],
    [/PyInstaller|python3?\.dll/i, "Python (PyInstaller)"],
    [/libcef\.dll/i, "Chromium Embedded (CEF)"],
    [/Qt5?Core\.dll|Qt[0-9]\.dll/i, "Qt"],
    [/UPX!/i, "UPX-packed"],
    [/\.NET Framework/i, ".NET Framework"],
  ];
  for (const [re, label] of markers) {
    if (re.test(hay) && !meta.detectedMarkers.includes(label)) meta.detectedMarkers.push(label);
  }
  return meta;
}

function peMetaText(meta: PeMeta): string {
  const lines = [
    "# Windows executable — static metadata",
    "",
    "Non-invasive PE header inspection. No code is executed and no protections",
    "are bypassed.",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| File size | ${meta.fileSize.toLocaleString()} bytes |`,
    `| Architecture | ${meta.machine} (${meta.machineHex}) |`,
    `| Subsystem | ${meta.subsystem} |`,
    `| Link timestamp | ${meta.timestamp} |`,
    `| Entry point (RVA) | ${meta.entryPoint} |`,
    `| Image base | ${meta.imageBase} |`,
    `| Managed (.NET) | ${meta.isDotNet ? "yes" : "no"} |`,
    `| UPX packed (heuristic) | ${meta.isUPX ? "yes" : "no"} |`,
    "",
    "## Sections",
    "",
    ...meta.sections.map((s) => `- \`${s.name}\` — ${s.size.toLocaleString()} bytes — ${s.flags.join(", ") || "no flags"}`),
    "",
    "## Imported libraries",
    "",
    meta.imports.length
      ? meta.imports.map((d) => `- \`${d}\``).join("\n")
      : "- none found (no import directory, or the table could not be resolved)",
    "",
    "## Heuristic runtime markers",
    meta.detectedMarkers.length
      ? meta.detectedMarkers.map((m) => `- ${m}`).join("\n")
      : "- none detected in the first 2 MB of file data",
    "",
    "## Notes",
    "- The link timestamp is stored by the compiler and is not a reliable build date.",
    "- Detected runtimes are string-marker heuristics, not guarantees.",
  ];
  return lines.join("\n");
}

export function exeProvider(bytes: Uint8Array, name: string): Provider {
  let meta: PeMeta | null = null;
  return {
    kind: "exe",
    name,
    label: "Windows executable (static)",
    notes: ["EXE inspected statically (PE headers only). No code execution."],
    get meta() {
      if (!meta) meta = parsePe(bytes);
      const m = meta;
      return {
        Architecture: m.machine,
        Subsystem: m.subsystem,
        "Link timestamp": m.timestamp,
        "Managed (.NET)": m.isDotNet ? "yes" : "no",
        "UPX packed": m.isUPX ? "yes (heuristic)" : "no",
        "File size": `${m.fileSize.toLocaleString()} bytes`,
        "Runtime markers": m.detectedMarkers.join(", ") || "none",
        "Imported DLLs": m.imports.length
          ? m.imports.slice(0, 12).join(", ") + (m.imports.length > 12 ? ` +${m.imports.length - 12} more` : "")
          : "none found",
      };
    },
    peMeta() {
      if (!meta) meta = parsePe(bytes);
      const m = meta;
      return {
        machine: m.machine,
        subsystem: m.subsystem,
        timestamp: m.timestamp,
        entryPoint: m.entryPoint,
        imageBase: m.imageBase,
        isDotNet: m.isDotNet,
        isUPX: m.isUPX,
        sections: m.sections,
        imports: m.imports,
        markers: m.detectedMarkers,
        fileSize: m.fileSize,
      };
    },
    strings() {
      return notableStrings(bytes, 40);
    },
    async load() {
      if (!meta) meta = parsePe(bytes);
      return [{ path: "[pe-metadata].md", isDir: false, size: bytes.length }];
    },
    readText: memoRead(async (path: string) => {
      if (path === "[pe-metadata].md") {
        if (!meta) meta = parsePe(bytes);
        return peMetaText(meta);
      }
      return null;
    }),
  };
}

// ---------------------------------------------------------------------------
// Dispatch helper for drag & drop
// ---------------------------------------------------------------------------

export async function providerFromDrop(item: DataTransferItem): Promise<Provider | null> {
  if (item.kind !== "file") return null;
  const entry = (item as any).webkitGetAsEntry?.();
  if (entry && entry.isDirectory) {
    try {
      const handle = await (item as any).getAsFileSystemHandle?.();
      if (handle && handle.kind === "directory") return browserFolderProvider(handle);
    } catch {
      /* fall through */
    }
    return null;
  }
  const file = item.getAsFile();
  if (!file) return null;
  return providerFromFile(file);
}

export async function providerFromFile(file: File): Promise<Provider> {
  const name = file.name;
  const lower = name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (lower.endsWith(".zip")) return zipProvider(bytes, name, "zip");
  if (lower.endsWith(".apk") || lower.endsWith(".aab")) return apkProvider(bytes, name);
  if (lower.endsWith(".exe") || lower.endsWith(".dll") || lower.endsWith(".msi")) {
    return exeProvider(bytes, name);
  }
  throw new Error("Unsupported file type. Drop a folder, .zip, .apk, or .exe.");
}

export async function pickFolderBrowser(): Promise<Provider | null> {
  const w = window as any;
  if (typeof w.showDirectoryPicker === "function") {
    try {
      const handle = await w.showDirectoryPicker();
      return browserFolderProvider(handle);
    } catch {
      return null; // user cancelled
    }
  }
  return null;
}

export function isTextLikeFile(name: string): boolean {
  return isTextPath(name);
}

export { strFromU8 };
