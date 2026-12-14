// Bundles a TypeScript test file (with the project's bundler-style, extension-
// less imports) into tmp/.build/<name>.mjs so plain node can run it.
//
// Node's --experimental-strip-types needs explicit file extensions on relative
// imports; the app itself relies on Vite resolving them. Rather than sprinkle
// .ts suffixes through application source to satisfy a test runner, the test is
// bundled first. Uses the esbuild already present as a Vite dependency.
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const entry = process.argv[2];
if (!entry) {
  console.error("usage: node tmp/run-test.mjs <tmp/some.test.ts>");
  process.exit(2);
}

const outfile = resolve(".build", basename(entry).replace(/\.tsx?$/, ".mjs"));
mkdirSync(".build", { recursive: true });

await build({
  entryPoints: [resolve("tmp", entry)],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // Keep node built-ins external; there are no third-party imports in the tests.
  external: ["node:*"],
  logLevel: "warning",
});

await import(pathToFileURL(outfile).href);
