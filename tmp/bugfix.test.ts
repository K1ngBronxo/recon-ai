// Tests for the share-link store.
//
// Run with:  node tmp/run-test.mjs bugfix.test.ts
//
// A share link is public and unguessable, so the store's ownership and lifecycle
// rules are worth pinning down: ids are random, only the creator can revoke, and
// a listing includes exactly that account's links.

import {
  createShare,
  getShare,
  revokeShare,
  sharesFor,
  resetShareStore,
} from "../api/_lib/shareStore.ts";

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

resetShareStore();

const first = createShare({ uid: "alice", name: "Repo A", report: { score: 1 } });
check("create returns a non-empty id", typeof first.id === "string" && first.id.length >= 16);
check("create records the owner", first.uid === "alice");
check("an expiry is set in the future", first.expiresAt > Date.now());

check("get returns the stored entry", getShare(first.id)?.name === "Repo A");
check("an unknown id is null", getShare("nope") === null);

const second = createShare({ uid: "bob", name: "Repo B", report: {} });
check("two links get different ids", first.id !== second.id);

check("listing is scoped to the owner", sharesFor("alice").length === 1);
check("listing does not leak another account's links", sharesFor("alice")[0].id === first.id);
check("a new account starts empty", sharesFor("carol").length === 0);

check("a non-owner cannot revoke", revokeShare(first.id, "bob") === false);
check("the link survives a failed revoke", getShare(first.id) !== null);

check("the owner can revoke", revokeShare(first.id, "alice") === true);
check("a revoked link is gone", getShare(first.id) === null);

const third = createShare({ uid: "alice", name: "Repo C", report: {} });
const listed = sharesFor("alice");
check("listing is newest first", listed[0]?.id === third.id);
check("listing counts only the owner's links", listed.length === 1);

resetShareStore();
check("reset empties the store", getShare(third.id) === null);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
