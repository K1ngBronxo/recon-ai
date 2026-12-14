// Unit tests for the import-graph resolver fixes (the "0 importers · imports 0"
// bug): Go module-path imports, Rust crate::/mod paths and Java packages must
// resolve to real repo files so the 3D map has edges to draw.
//
// Run: node tmp/run-test.mjs rank.test.ts

import assert from "node:assert/strict";
import { extractSpecifiers, goModulePathsFromGoMod } from "../src/lib/recon/rank.ts";

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log("  ok  " + name);
  } catch (e) {
    failed++;
    console.log("  FAIL " + name);
    console.log("      " + (e instanceof Error ? e.message : String(e)));
  }
}

console.log("go module path parsing");
check("go.mod module line is extracted", () => {
  const paths = goModulePathsFromGoMod("module github.com/acme/rocket\n\ngo 1.22\n");
  assert.deepEqual(paths, ["github.com/acme/rocket"]);
});
check("no module line yields empty", () => {
  assert.deepEqual(goModulePathsFromGoMod("go 1.22\n"), []);
});

console.log("go import extraction");
check("named and blank imports are pulled from the import block", () => {
  const src = `package engine\n\nimport (\n\t"fmt"\n\n\t"github.com/acme/rocket/internal/policy"\n\t_ "github.com/acme/rocket/internal/logging"\n)\n`;
  const specs = extractSpecifiers("internal/policy/engine.go", src);
  assert.ok(specs.includes("github.com/acme/rocket/internal/policy"), JSON.stringify(specs));
  assert.ok(specs.includes("github.com/acme/rocket/internal/logging"));
  assert.ok(specs.includes("fmt"));
});

console.log("java + rust extraction");
check("java package imports are pulled", () => {
  const specs = extractSpecifiers("Main.java", "import com.acme.core.Engine;\nimport java.util.List;\n");
  assert.ok(specs.includes("com.acme.core.Engine"));
});
check("rust crate paths are pulled", () => {
  const specs = extractSpecifiers("src/main.rs", "mod engine;\nuse crate::engine::run;\n");
  assert.ok(specs.includes("crate::engine::run"), JSON.stringify(specs));
  assert.ok(specs.includes("engine"));
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
