// Tests for the client-side provider registry and per-analysis chat ledger.
//
// Run with:  node tmp/run-test.mjs client.test.ts
//
// The app is BYOK: every AI request uses a key the user supplies (or a local
// model), so the provider registry is the part of the client that decides where
// a request goes. `lib/usage.ts` remains a genuine client concern too — the
// per-analysis chat counter is a UI cap, not a spend control.

import {
  BYOK_PROVIDERS,
  PROVIDERS,
  PROVIDER_IDS,
  getProvider,
  isKnownProvider,
} from "../src/lib/providers/registry.ts";
import { checkChatAllowed, recordChat, chatUsed, resetChatLedger } from "../src/lib/usage.ts";

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const memory = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
};

console.log("\nprovider registry");

check("every provider is selectable (no hidden entries)", BYOK_PROVIDERS.length === PROVIDERS.length);
check(
  "provider ids are unique",
  new Set(PROVIDER_IDS).size === PROVIDER_IDS.length,
  PROVIDER_IDS.join(", "),
);
check("openrouter is the default fallback", getProvider("openrouter").id === "openrouter");
check("an unknown id falls back to openrouter", getProvider("does-not-exist").id === "openrouter");
check("isKnownProvider accepts a real id", isKnownProvider("ollama"));
check("isKnownProvider rejects a fake id", !isKnownProvider("managed"));
check("no provider is transport=managed", PROVIDERS.every((p) => p.transport !== ("managed" as any)));
check("every provider has a default model or is custom", PROVIDERS.every((p) => p.defaultModel || p.id === "custom"));
check("custom base URL is editable", getProvider("custom").editableBaseUrl === true);

console.log("\nchat ledger");

resetChatLedger();
check("a fresh analysis has nothing used", chatUsed("a1") === 0);

const gate1 = checkChatAllowed("a1", 2);
check("first message is allowed", gate1.allowed && gate1.remaining === 2);

recordChat("a1");
const gate2 = checkChatAllowed("a1", 2);
check("counter drops after one message", gate2.allowed && gate2.remaining === 1);

recordChat("a1");
const gate3 = checkChatAllowed("a1", 2);
check("cap is enforced at the boundary", !gate3.allowed && gate3.remaining === 0);

check("a different analysis has its own ledger", chatUsed("a2") === 0);
check("Infinity means no cap", checkChatAllowed("a1", Infinity).allowed);
check("a zero cap blocks", !checkChatAllowed("a2", 0).allowed);

resetChatLedger();
check("reset clears the ledger", chatUsed("a1") === 0);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
