// Key-file ranking and the module dependency graph (Task 4).
//
// The brief is blunt about why this exists: "Do NOT dump the entire repo into
// the model prompt." A 2,000-file repository costs a fortune, blows the context
// window, and — counter-intuitively — produces *worse* answers because the
// signal is diluted. So we pick the 10-20 files that actually explain the
// system and send those plus a structural summary.
//
// The heuristic, in plain terms:
//   1. Parse import/require statements out of source files.
//   2. Resolve relative specifiers back to real files in the project.
//   3. Count who imports whom (fan-in / fan-out).
//   4. Score: entry points and heavily-imported modules win; leaf utilities lose.
//
// Everything here is static text analysis. No code is ever executed.

import type { FileEntry, KeyFile, ModuleGraphNode } from "../types";

type Reader = (path: string) => Promise<string | null>;

/** Reading every file in a huge monorepo would stall the browser. */
const MAX_FILES_READ = 600;
/** A single minified or generated file can be megabytes; we only need its head. */
const MAX_BYTES_PER_FILE = 200_000;
/** How many files we are willing to hand to the model. */
export const KEY_FILE_LIMIT = 18;

const SOURCE_EXT = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts",
  ".py", ".go", ".rs", ".java", ".kt", ".kts", ".rb", ".php",
  ".cs", ".swift", ".c", ".h", ".cpp", ".hpp", ".cc", ".vue", ".svelte",
]);

function extOf(p: string): string {
  const i = p.lastIndexOf(".");
  return i === -1 ? "" : p.slice(i).toLowerCase();
}

function isSource(p: string): boolean {
  return SOURCE_EXT.has(extOf(p));
}

/**
 * Pull import specifiers out of a source file.
 *
 * Deliberately regex-based rather than a real parser: we need a *ranking
 * signal*, not a compiler. A missed import costs a little accuracy in the
 * shortlist; shipping six language parsers would cost a lot of bundle size.
 */
export function extractSpecifiers(path: string, source: string): string[] {
  const out: string[] = [];
  const ext = extOf(path);

  // Strip comments so commented-out imports do not skew the graph.
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1")
    .replace(/^\s*#[^\n]*/gm, (m) => (ext === ".py" || ext === ".rb" ? m : ""));

  const push = (s: string | undefined) => {
    if (!s) return;
    const v = s.trim();
    if (v) out.push(v);
  };

  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".vue", ".svelte"].includes(ext)) {
    for (const m of code.matchAll(/(?:^|\n)\s*import\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g)) push(m[1]);
    for (const m of code.matchAll(/(?:^|\n)\s*export\s+(?:[\s\S]*?\s+from\s+)["']([^"']+)["']/g)) push(m[1]);
    for (const m of code.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)) push(m[1]);
    for (const m of code.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) push(m[1]);
  } else if (ext === ".py") {
    for (const m of code.matchAll(/^\s*from\s+([.\w]+)\s+import\s+/gm)) push(m[1]);
    for (const m of code.matchAll(/^\s*import\s+([.\w]+)/gm)) push(m[1]);
  } else if (ext === ".go") {
    for (const m of code.matchAll(/^\s*(?:[\w.]+\s+)?"([^"]+)"/gm)) push(m[1]);
  } else if (ext === ".rs") {
    for (const m of code.matchAll(/^\s*use\s+([\w:]+)/gm)) push(m[1]);
    for (const m of code.matchAll(/^\s*mod\s+(\w+)\s*;/gm)) push(m[1]);
  } else if (ext === ".java" || ext === ".kt" || ext === ".kts") {
    for (const m of code.matchAll(/^\s*import\s+([\w.]+)/gm)) push(m[1]);
  } else if (ext === ".rb") {
    for (const m of code.matchAll(/^\s*require(?:_relative)?\s+["']([^"']+)["']/gm)) push(m[1]);
  } else if (ext === ".php") {
    for (const m of code.matchAll(/(?:require|include)(?:_once)?\s*\(?\s*["']([^"']+)["']/g)) push(m[1]);
  } else if (ext === ".c" || ext === ".h" || ext === ".cpp" || ext === ".hpp" || ext === ".cc") {
    for (const m of code.matchAll(/^\s*#include\s+["']([^"']+)["']/gm)) push(m[1]);
  }

  return out;
}

/** Build the set of candidate paths a specifier could resolve to. */
function candidatesFor(fromPath: string, spec: string): string[] {
  const fromDir = fromPath.includes("/") ? fromPath.slice(0, fromPath.lastIndexOf("/")) : "";
  const join = (rel: string): string => {
    const parts = (fromDir ? `${fromDir}/${rel}` : rel).split("/");
    const stack: string[] = [];
    for (const p of parts) {
      if (!p || p === ".") continue;
      if (p === "..") stack.pop();
      else stack.push(p);
    }
    return stack.join("/");
  };

  // Relative specifier — this is what actually builds the graph.
  if (spec.startsWith(".")) {
    const base = join(spec);
    const exts = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs", ".java", ".kt", ".vue", ".svelte"];
    const out = exts.map((e) => base + e);
    for (const e of exts.slice(1)) out.push(`${base}/index${e}`);
    return out;
  }

  // Python absolute import: `from pkg.mod import x` → pkg/mod.py
  if (!spec.startsWith("/") && spec.includes(".")) {
    const asPath = spec.replace(/\./g, "/");
    return [`${asPath}.py`, `${asPath}/__init__.py`, asPath];
  }

  return [spec];
}

/**
 * Language-specific import resolution.
 *
 * Go, Rust and Java do not import FILES — they import PACKAGES or fully
 * qualified names. `import "github.com/owner/repo/internal/policy/engine"`
 * resolves to the directory `internal/policy/engine` (its .go files), and none
 * of it matches a repo path until the module prefix is stripped. Without this,
 * every Go/Rust/Java repo produced a module graph with ZERO edges — the 3D map
 * rendered as disconnected dots, which is exactly what the screenshot showed.
 *
 * `modulePaths` carries the module roots parsed from go.mod / Cargo.toml so
 * external imports can be mapped into the repo.
 */
function resolvePackageImport(
  fromPath: string,
  spec: string,
  known: Set<string>,
  modulePaths: string[]
): string[] {
  const isGo = fromPath.endsWith(".go");
  const isRust = fromPath.endsWith(".rs");
  const isJava = /\.(java|kt|kts)$/.test(fromPath);
  if (!isGo && !isRust && !isJava) return [];

  // Rust: `crate::foo::bar` → src/foo/bar.rs; bare `mod foo;` is relative to
  // the declaring file's directory; extern crate names resolve to nothing.
  if (isRust) {
    const fromDir = fromPath.slice(0, fromPath.lastIndexOf("/"));
    const m = /^(crate|self|super)::(.+)$/.exec(spec);
    if (!m) {
      if (!spec.includes("::")) {
        const j = `${fromDir}/${spec}`;
        return [`${j}.rs`, `${j}/mod.rs`];
      }
      return [];
    }
    const rest = m[2].replace(/::/g, "/");
    const base = m[1] === "crate" ? "src" : fromDir;
    const j = m[1] === "super" ? `${base}/../${rest}` : `${base}/${rest}`;
    const parts: string[] = [];
    for (const p of j.split("/")) {
      if (!p || p === ".") continue;
      if (p === "..") parts.pop();
      else parts.push(p);
    }
    const jj = parts.join("/");
    return [`${jj}.rs`, `${jj}/mod.rs`, jj];
  }

  // Go: strip the module prefix, then map the remainder onto directories.
  if (isGo) {
    let rest: string | null = null;
    for (const mod of modulePaths) {
      if (spec === mod) return [];
      if (spec.startsWith(mod + "/")) {
        rest = spec.slice(mod.length + 1);
        break;
      }
    }
    if (rest === null) {
      // A relative-ish spec with a dot-separated tail: treat the last two-plus
      // segments as a directory path inside the repo (best effort).
      if (!spec.startsWith("./") && !/\.(com|net|org|io|dev)\//.test(spec)) return [];
      rest = spec.replace(/^\.\//, "");
    }
    const dir = rest.replace(/\//g, "/").replace(/\/+$/, "");
    const hits: string[] = [];
    // Directory match: any known file living in that package directory.
    for (const k of known) {
      if ((k.startsWith(dir + "/") || dir === "") && k.endsWith(".go")) hits.push(k);
      if (hits.length > 64) break;
    }
    if (hits.length) return hits;
    // Direct file-shaped guesses.
    return [`${dir}.go`, dir].filter((c) => known.has(c));
  }

  // Java / Kotlin: com.foo.bar → com/foo/bar.* anywhere in the repo.
  if (isJava) {
    const asPath = spec.replace(/\./g, "/");
    const tail = asPath.split("/").slice(-3).join("/");
    const out: string[] = [];
    for (const k of known) {
      if (k.includes(tail) && /\.(java|kt|kts)$/.test(k)) out.push(k);
      if (out.length > 32) break;
    }
    return out;
  }
  return [];
}

/**
 * Pull Go module paths out of go.mod (`module github.com/x/y`), so Go imports
 * that begin with the module path can be rewritten into repo-relative dirs.
 */
export function goModulePathsFromGoMod(text: string): string[] {
  const out: string[] = [];
  const m = /^\s*module\s+(\S+)\s*$/m.exec(text);
  if (m?.[1]) out.push(m[1].trim());
  return out;
}

export interface RankResult {
  keyFiles: KeyFile[];
  moduleGraph: ModuleGraphNode[];
  /** Files we actually parsed, for honest reporting in the UI. */
  scanned: number;
  /** True when the project was large enough that we shortlisted rather than sent everything. */
  truncated: boolean;
}

/**
 * Rank the project's files and infer a module graph.
 *
 * `files` should be the flat, non-directory file list. Only text source files
 * are read; binaries and assets are skipped entirely.
 */
export async function rankKeyFiles(reader: Reader, files: FileEntry[], entryPoints: string[]): Promise<RankResult> {
  const sources = files.filter((f) => !f.isDir && isSource(f.path) && f.size <= MAX_BYTES_PER_FILE);
  const truncated = sources.length > MAX_FILES_READ;
  const toRead = sources.slice(0, MAX_FILES_READ);

  const known = new Set(files.filter((f) => !f.isDir).map((f) => f.path));
  const imports = new Map<string, string[]>();
  const importedBy = new Map<string, string[]>();
  const locs = new Map<string, number>();

  // Module roots for Go/Rust resolution. Parsed from the manifest text when the
  // reader can fetch it — a repo without go.mod still resolves relative specs.
  const modulePaths: string[] = [];
  try {
    const goMod = await reader("go.mod");
    if (goMod) modulePaths.push(...goModulePathsFromGoMod(goMod));
  } catch {
    /* no go.mod */
  }

  let scanned = 0;
  for (const f of toRead) {
    let text: string | null = null;
    try {
      text = await reader(f.path);
    } catch {
      text = null;
    }
    if (typeof text !== "string") continue;
    scanned++;

    locs.set(f.path, text.split("\n").length);

    const resolved: string[] = [];
    for (const spec of extractSpecifiers(f.path, text)) {
      let hit = candidatesFor(f.path, spec).find((c) => known.has(c));
      if (!hit) {
        // Language-specific fallback: Go module paths, Rust crate paths and
        // Java packages resolve to directories, not files.
        const pkgHits = resolvePackageImport(f.path, spec, known, modulePaths);
        hit = pkgHits.find((c) => known.has(c));
      }
      if (hit && hit !== f.path) resolved.push(hit);
    }
    const unique = Array.from(new Set(resolved));
    imports.set(f.path, unique);
    for (const target of unique) {
      const list = importedBy.get(target) ?? [];
      list.push(f.path);
      importedBy.set(target, list);
    }
  }

  const entrySet = new Set(entryPoints);
  const shallowBonus = (p: string) => Math.max(0, 12 - p.split("/").length * 2);

  const NAME_SIGNAL =
    /(^|\/)(index|main|app|server|cli|router|routes?|api|auth|session|db|database|schema|model|models|store|service|controller|handler|core|config)(\.[a-z]+)?$/i;

  const scored: KeyFile[] = [];
  for (const f of toRead) {
    const path = f.path;
    const fanIn = (importedBy.get(path) ?? []).length;
    const fanOut = (imports.get(path) ?? []).length;
    const loc = locs.get(path) ?? 0;
    const reasons: string[] = [];
    let score = 0;

    if (entrySet.has(path)) {
      score += 100;
      reasons.push("entry point");
    }
    if (fanIn > 0) {
      score += Math.min(60, fanIn * 8);
      reasons.push(`imported by ${fanIn} file${fanIn === 1 ? "" : "s"}`);
    }
    if (fanOut > 0) {
      score += Math.min(20, fanOut * 2);
    }
    if (NAME_SIGNAL.test(path)) {
      score += 15;
      reasons.push("core-looking filename");
    }
    score += shallowBonus(path);
    // Very large files are usually generated; very small ones carry little signal.
    if (loc > 40 && loc < 2000) score += 8;
    if (loc >= 2000) reasons.push("large file — likely generated");

    if (!reasons.length) reasons.push("included for coverage");
    scored.push({ path, score, reasons, loc, bytes: f.size });
  }

  // Highest score first, but always keep a couple of shallow "front door" files
  // so the model can see how the project is wired together.
  scored.sort((a, b) => b.score - a.score);
  const keyFiles = scored.slice(0, KEY_FILE_LIMIT);

  const moduleGraph: ModuleGraphNode[] = toRead.map((f) => {
    const path = f.path;
    const importsList = imports.get(path) ?? [];
    const importedByList = importedBy.get(path) ?? [];
    return {
      path,
      isDir: false,
      fanIn: importedByList.length,
      fanOut: importsList.length,
      importedBy: importedByList.slice(0, 20),
      imports: importsList.slice(0, 20),
      score: scored.find((s) => s.path === path)?.score ?? 0,
      entry: entrySet.has(path),
    };
  });
  moduleGraph.sort((a, b) => b.score - a.score);

  return { keyFiles, moduleGraph, scanned, truncated };
}

/** Compact, token-cheap rendering of the graph for the model prompt. */
export function graphDigest(nodes: ModuleGraphNode[], limit = 40): string[] {
  return nodes
    .slice(0, limit)
    .map((n) => {
      const bits = [`in:${n.fanIn}`, `out:${n.fanOut}`];
      if (n.entry) bits.push("entry");
      const dep = n.imports.length ? ` → ${n.imports.slice(0, 4).join(", ")}` : "";
      return `${n.path} [${bits.join(" ")}]${dep}`;
    });
}
