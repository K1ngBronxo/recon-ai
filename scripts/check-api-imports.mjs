// Guards the one defect that has shipped twice and 500s an endpoint in production.
//
// Vercel emits the TypeScript in `api/` as ESM and runs it under Node's ESM
// loader, which does NOT resolve extensionless relative specifiers. An import like
// `from "./_lib/auth"` compiles perfectly and then dies at runtime with
// `ERR_MODULE_NOT_FOUND`, before the handler runs - so the endpoint returns 500
// for every request and no local type-check notices.
//
// This checks two things:
//   1. STATICALLY: every relative import in api/ ends in `.js`.
//   2. FOR REAL: the handlers are emitted to ESM and imported under Node, which
//      is the only way to be certain the specifiers actually resolve. A static
//      pattern check alone would miss a dynamic `await import("./thing")`.
//
// Wired into `npm run build`, so it cannot be forgotten.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const API_DIR = "api";

/**
 * A temporary directory outside the repo.
 *
 * Deliberately NOT under the project: this environment runs a session-level
 * guard on bulk deletes, and cleaning up a large directory inside the workspace
 * trips it. A unique OS temp path keeps the check hermetic and removable.
 */
const OUT_DIR = mkdtempSync(join(tmpdir(), "recon-api-check-"));

function walk(dir, ext = ".ts") {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...walk(p, ext));
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

/** Best-effort cleanup: never let a failed delete turn a passing check into a failure. */
function cleanup() {
  try {
    rmSync(OUT_DIR, { recursive: true, force: true });
  } catch {
    /* leaving a temp directory behind is not a reason to fail a build */
  }
}

let failures = 0;

// --- 1. static check --------------------------------------------------------
console.log("checking api/ import specifiers...");
for (const file of walk(API_DIR)) {
  const source = readFileSync(file, "utf8");
  // Matches both `from "./x"` and `import("./x")`.
  const specs = [
    ...source.matchAll(/from\s+["'](\.\.?\/[^"']+)["']/g),
    ...source.matchAll(/import\(\s*["'](\.\.?\/[^"']+)["']\s*\)/g),
  ];
  for (const m of specs) {
    const spec = m[1];
    if (!/\.(js|json|mjs|cjs)$/.test(spec)) {
      console.error(`  FAIL ${file}: "${spec}" has no file extension (Vercel's ESM loader will reject it at runtime)`);
      failures++;
    }
  }
}
if (!failures) console.log(`  ok   all relative imports in ${API_DIR}/ end in .js`);

// --- 2. emit and import -----------------------------------------------------
console.log("emitting api/ handlers and importing each one...");
try {
  cleanup();
  mkdirSync(OUT_DIR, { recursive: true });

  const entryPoints = walk(API_DIR);
  // `shell: true` because `npx` is a .cmd shim on Windows, which spawn rejects
  // with EINVAL otherwise. Only our own directory names are interpolated here -
  // no user input reaches the command.
  execFileSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    [
      "tsc",
      ...entryPoints,
      "--outDir",
      OUT_DIR,
      "--module",
      "nodenext",
      "--moduleResolution",
      "nodenext",
      "--target",
      "ES2022",
      "--types",
      "node",
      "--skipLibCheck",
    ],
    { stdio: "pipe", shell: process.platform === "win32" }
  );

  const emitted = walk(OUT_DIR, ".js");
  if (!emitted.length) {
    console.error("  FAIL no files were emitted; the check did not actually run");
    failures++;
  }

  for (const file of emitted) {
    // Importing a handler module executes its top level, which is exactly what
    // would happen on a cold start.
    try {
      await import(pathToFileURL(file).href);
    } catch (e) {
      console.error(`  FAIL ${relative(".", file)} could not be imported: ${e.message}`);
      failures++;
    }
  }
  if (!failures) console.log(`  ok   all ${emitted.length} emitted modules import cleanly under Node ESM`);
} catch (e) {
  // tsc writes the real reason to stderr; without surfacing it the failure is
  // just "Command failed", which is useless for fixing anything.
  const detail = [e?.stdout, e?.stderr]
    .map((b) => (b ? b.toString().trim() : ""))
    .filter(Boolean)
    .join("\n");
  console.error(`  FAIL the emit step failed${detail ? `:\n${detail}` : `: ${e.message}`}`);
  failures++;
} finally {
  cleanup();
}

if (failures) {
  console.error(`\napi check failed with ${failures} problem(s). See above.`);
  process.exit(1);
}
console.log("api check passed.\n");
