// Tests for the shared rate limiter.
//
// Run with:  node tmp/run-test.mjs ratelimit.test.ts
//
// The limiter gates CVE lookups and share-link management, so its failure modes
// are all availability or all abundance: block legitimately (bad), or let a
// flood through (worse). The properties tested here are the ones that keep both
// directions honest.

import { rateLimit, clientIp, resetRateLimits } from "../api/_lib/ratelimit.ts";

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean, detail = ""): void {
  if (condition) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
}

const OPTS = { max: 3, windowMs: 1000 };

// ---------------------------------------------------------------------------
console.log("window behaviour");
resetRateLimits();
check("1st allowed", rateLimit("a", OPTS, 0).allowed);
check("2nd allowed", rateLimit("a", OPTS, 10).allowed);
check("3rd allowed", rateLimit("a", OPTS, 20).allowed);
const blocked = rateLimit("a", OPTS, 30);
check("4th blocked", !blocked.allowed);
check("blocked reports retry-after", blocked.retryAfterSeconds >= 1);
check("remaining is 0 when blocked", blocked.remaining === 0);
check("a different key is unaffected", rateLimit("b", OPTS, 30).allowed);

// ---------------------------------------------------------------------------
console.log("\nwindow resets");
check("after the window passes it is allowed again", rateLimit("a", OPTS, 1100).allowed);
check("and starts a fresh full window", rateLimit("a", OPTS, 1110).allowed && rateLimit("a", OPTS, 1120).allowed);
check("then blocks again", !rateLimit("a", OPTS, 1130).allowed);

// ---------------------------------------------------------------------------
console.log("\nretry-after is exact");
resetRateLimits();
rateLimit("c", { max: 1, windowMs: 5000 }, 1000);
rateLimit("c", { max: 1, windowMs: 5000 }, 1010);
const retry = rateLimit("c", { max: 1, windowMs: 5000 }, 1020);
check("blocked again", !retry.allowed);
check("retry-after rounds up to the window edge", retry.retryAfterSeconds === Math.ceil((1000 + 5000 - 1020) / 1000));

// ---------------------------------------------------------------------------
console.log("\neviction keeps the map bounded");
resetRateLimits();
// Push past the default cap with one-shot keys; each is a fresh window so all
// are allowed, and the map must not grow without bound.
for (let i = 0; i < 7000; i++) {
  rateLimit(`ip-${i}`, { max: 1, windowMs: 60_000 }, i);
}
// The very first keys should have been evicted (oldest first), so they are
// treated as unseen and allowed again — the opposite of a permanent block.
check("an evicted key is not permanently blocked", rateLimit("ip-0", { max: 1, windowMs: 60_000 }, 7000).allowed);

// ---------------------------------------------------------------------------
console.log("\nclientIp reads the platform headers");
check("prefers x-forwarded-for's first entry", clientIp({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }) === "1.2.3.4");
check("falls back to x-real-ip", clientIp({ "x-real-ip": "9.9.9.9" }) === "9.9.9.9");
check("falls back to the socket address", clientIp({}, "127.0.0.1") === "127.0.0.1");
check("unknown when nothing is present", clientIp({}) === "unknown");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
