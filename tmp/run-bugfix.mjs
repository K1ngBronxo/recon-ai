// Launcher for the share-store suite.
//
// Kept as a named entry point so older notes still work; it simply delegates to
// the shared esbuild runner.
//
// Run with:  node tmp/run-bugfix.mjs
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

process.argv[2] = "bugfix.test.ts";
await import(pathToFileURL(resolve("tmp/run-test.mjs")).href);
