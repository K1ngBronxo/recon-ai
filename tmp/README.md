# tmp/ - development checks

Scratch tooling, not shipped code. Nothing here is imported by the app.

## Test suites

A handful of focused suites cover the parts of this app that guard access or
correctness. They are plain assertion scripts - no test framework, no extra
dependency.

```powershell
# Supabase access-token verification (ES256, claims, failure paths).
node --experimental-strip-types tmp/auth.test.ts

# Per-IP sliding-window rate limiter.
node tmp/run-test.mjs ratelimit.test.ts

# File-ranking heuristics for the analysis digest.
node tmp/run-test.mjs rank.test.ts

# Provider registry and the per-analysis chat ledger.
node tmp/run-test.mjs client.test.ts

# Share-link store (ownership, revocation, listing).
node tmp/run-test.mjs bugfix.test.ts
```

### Why two runners

`api/_lib/auth.ts` is standalone, so Node's built-in TypeScript stripping runs
its test directly. Everything else uses Vite-style extensionless relative
imports, which Node's ESM resolver rejects, so `tmp/run-test.mjs` bundles the
test with the esbuild that already ships as a Vite dependency and then runs the
bundle. That avoids sprinkling `.ts` extensions through application code to
satisfy a test runner.

## Browser verification

Drives headless Chrome over the DevTools Protocol using Node 22's built-in
`WebSocket` - no Puppeteer, no Playwright. All expect Chrome at the default
Windows install path.

```powershell
# Start the app first: npm run dev

# Layout: document overflow and elements past the viewport edge, at several widths.
node tmp/measure.mjs "http://localhost:5173/" 390,768,1024,1440 780

# Why is one element too wide? Walks the ancestor chain to find the box that
# failed to constrain it.
node tmp/probe.mjs "http://localhost:5173/" 390 Languages
```

`measure.mjs` distinguishes genuinely overflowing elements from intentionally
off-canvas drawers.

### Verifying the 3D architecture map

The map needs real WebGL. `verify-map.mjs` expects a throwaway harness (an HTML
entry plus a tsx file rendering `<ArchitectureMap>` with synthetic moduleGraph
data) and checks, in a real browser:

- the component leaves its loading state and does not error,
- a canvas exists with a non-zero size,
- the framebuffer contains non-background pixels (it actually drew a graph),
- clicking a node selects it and reveals the "Open the code" control,
- the SVG export is well-formed and contains a circle per node plus its edges.

```powershell
node tmp/verify-map.mjs
```

The harness is not checked in - recreate it under `tmp/` when needed, and delete
it afterwards so it cannot drift out of sync with the component.
