// The scan pipeline: turns any Provider (folder, zip, github, apk, exe) into
// a complete ProjectAnalysis. All detection runs locally; AI sections are
// generated on demand by the UI, never blocking the import.
import type { FileEntry, Progress, ProjectAnalysis, TreeNode } from "../types";
import type { Provider } from "../providers";
import { isTextPath } from "../providers";
import { uid } from "../store";
import { detectBuildSystems, detectConfigFiles, detectEntryPoints, detectFrameworks, detectLanguages, readReadme } from "./detect";
import { parseDependencies } from "./deps";
import { runSecurityScan } from "./security";
import { rankKeyFiles } from "./rank";
import { suggestQuestions } from "./suggest";

export function createReader(p: Provider, onRead?: () => void) {
  const cache = new Map<string, string | null>();
  return async (path: string): Promise<string | null> => {
    if (cache.has(path)) return cache.get(path)!;
    const v = await p.readText(path).catch(() => null);
    cache.set(path, v);
    // Cached hits are free, so only genuine reads are reported — that keeps the
    // counter honest rather than double-counting a file two stages both touch.
    onRead?.();
    return v;
  };
}

export function buildTree(files: FileEntry[]): TreeNode[] {
  const root: TreeNode[] = [];
  const map = new Map<string, TreeNode>();
  for (const f of files) {
    const parts = f.path.split("/");
    let level = root;
    let cur = "";
    for (let i = 0; i < parts.length; i++) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      const last = i === parts.length - 1;
      let node = map.get(cur);
      if (!node) {
        node = {
          name: parts[i],
          path: cur,
          isDir: last ? f.isDir : true,
          size: last && !f.isDir ? f.size : 0,
          children: [],
        };
        map.set(cur, node);
        level.push(node);
      }
      if (!last) level = node.children;
    }
  }
  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    for (const n of nodes) sort(n.children);
  };
  sort(root);
  return root;
}

export async function analyzeProject(
  p: Provider,
  onProgress?: (pr: Progress) => void
): Promise<ProjectAnalysis> {
  // Progress is driven from two places.
  //
  // The stage boundaries below are coarse and, for a GitHub import, deeply
  // misleading on their own: the security scan and the ranking pass walk
  // hundreds of files whose contents still have to come off the network, so the
  // bar used to park on one number for the better part of a minute while the
  // import was in fact working. The reader therefore also reports the
  // provider's download counter, which advances the bar *within* the current
  // stage band and shows the file count in the label.
  let floor = 0;
  let ceil = 100;
  let stageLabel = "";
  let lastPct = -1;
  let lastAt = 0;
  /** Highest fraction reported in this stage — see onRead. */
  let stageFrac = 0;

  const report = (pct: number, label: string, force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    const rounded = Math.round(pct * 2) / 2;
    // Throttle: hundreds of reads would otherwise mean hundreds of renders.
    if (!force && (rounded === lastPct || now - lastAt < 90)) return;
    lastPct = rounded;
    lastAt = now;
    onProgress({ pct, label });
  };

  /** Enter a stage. `next` is the following stage's floor, so bands never gap. */
  const step = (pct: number, label: string, next = 100) => {
    floor = pct;
    ceil = next;
    stageLabel = label;
    stageFrac = 0;
    report(pct, label, true);
  };

  const onRead = () => {
    const dl = p.downloadProgress?.();
    if (!dl || !dl.total) return;
    // A provider that discovers extra work mid-scan grows its total, which would
    // otherwise walk the bar backwards. Hold the high-water mark instead.
    stageFrac = Math.max(stageFrac, Math.min(1, dl.done / dl.total));
    report(floor + (ceil - floor) * stageFrac, `${stageLabel} ${dl.done}/${dl.total}`);
  };

  step(4, "Loading source…", 12);
  const files = await p.load((l) => step(6, l, 12));

  step(12, "Building file tree…", 18);
  const tree = buildTree(files);

  step(18, "Detecting languages…", 26);
  const languages = detectLanguages(files);

  const reader = createReader(p, onRead);

  // Format-specific facts for binary inputs. Both are derived from bytes the
  // provider already holds in memory, so this costs no extra I/O — and it is
  // what makes the APK/EXE depth claims in the UI true rather than aspirational.
  // Without this the digest's ANDROID PACKAGE / BINARY HEADER sections never
  // fired, so the model was reasoning about a file tree alone.
  const apkMeta = p.apkMeta?.();
  const peMeta = p.peMeta?.();
  const binaryStrings = p.strings?.();

  step(26, "Detecting frameworks…", 36);
  const frameworks = await detectFrameworks(reader, files);

  step(36, "Parsing dependencies…", 48);
  const { deps, manifests, summary: depSummary } = await parseDependencies(reader, files);

  step(48, "Finding entry points…", 55);
  const entryPoints = await detectEntryPoints(reader, files);

  step(55, "Scanning build & config…", 68);
  const buildSystems = detectBuildSystems(files);
  const configFiles = detectConfigFiles(files);
  const readmePreview = await readReadme(reader, files);

  step(68, "Running security scan…", 80);
  const { findings: security, stats: scanStats } = await runSecurityScan(files, reader);

  // Task 4: build the import graph and pick the files worth sending to a model.
  // Runs before "Finalizing" so the shortlist is part of the saved analysis and
  // does not have to be recomputed on every AI request.
  step(80, "Ranking key files…", 92);
  const { keyFiles, moduleGraph, truncated } = await rankKeyFiles(reader, files, entryPoints);

  step(92, "Finalizing…", 100);

  const totalSize = files.filter((f) => !f.isDir).reduce((acc, f) => acc + f.size, 0);
  const notes = [...p.notes];
  if (files.length >= 50000) notes.push("File listing capped at 50,000 entries.");
  const textCandidates = files.filter((f) => !f.isDir && isTextPath(f.path) && f.size <= 400 * 1024).length;
  if (scanStats.filesScanned < textCandidates && textCandidates > 0) {
    notes.push("Security scan sampled a subset of files to stay fast — run exports for the full picture.");
  }
  if (truncated) {
    notes.push("This project is large, so the AI shortlist was built from the most significant source files.");
  }

  const analysis: ProjectAnalysis = {
    id: uid(),
    name: p.name,
    kind: p.kind,
    label: p.label,
    importedAt: Date.now(),
    fileCount: files.filter((f) => !f.isDir).length,
    totalSize,
    notes,
    sourceMeta: p.meta,
    flat: files.slice(0, 50000),
    tree,
    languages,
    frameworks,
    manifests,
    deps,
    depSummary,
    entryPoints,
    buildSystems,
    configFiles,
    readmePreview,
    security,
    scanStats,
    architecture: null,
    quality: null,
    readme: null,
    // --- Task 4 / Task 5 outputs ---
    keyFiles,
    moduleGraph,
    // --- Binary format facts (only present for APK / EXE) ---
    apkMeta,
    peMeta,
    strings: binaryStrings?.length ? binaryStrings : undefined,
  };

  // Task 5: derive the starter questions from the finished scan. Done last so
  // they can reference the security findings and entry points.
  analysis.suggestions = suggestQuestions(analysis);

  step(100, "Done");
  return analysis;
}
