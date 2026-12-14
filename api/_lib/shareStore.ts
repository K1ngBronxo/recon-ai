// Share-link storage.
//
// In-process and therefore ephemeral: a link stops resolving after a cold start
// or when a request lands on a different instance. That is a real limitation and
// it is stated to the user in the UI ("links remain available while the service
// stays warm").
//
// Swapping in durability is a two-function change — `createShare`/`getShare` on
// one side and a Supabase table on the other.

import { randomBytes } from "node:crypto";

export interface ShareEntry {
  id: string;
  uid: string;
  name: string;
  report: unknown;
  createdAt: number;
  expiresAt: number;
}

/** Share links live for 30 days. */
const TTL_MS = Number(process.env.SHARE_TTL_MS || 30 * 24 * 60 * 60 * 1000);

/** Hard ceiling on stored links, so an aggressive caller cannot exhaust memory. */
const MAX_ENTRIES = Number(process.env.SHARE_MAX_ENTRIES || 1000);

const shares = new Map<string, ShareEntry>();

function sweep(): void {
  const now = Date.now();
  for (const [id, entry] of shares) {
    if (entry.expiresAt < now) shares.delete(id);
  }
}

/**
 * A share id must be unguessable: it is the only thing protecting the report,
 * because the read path is public. 16 bytes of CSPRNG output is 128 bits.
 */
function newId(): string {
  return randomBytes(16).toString("base64url");
}

export function createShare(opts: { uid: string; name: string; report: unknown }): ShareEntry {
  sweep();

  // Evict the oldest link if we are at the ceiling rather than growing forever.
  if (shares.size >= MAX_ENTRIES) {
    let oldest: ShareEntry | null = null;
    for (const entry of shares.values()) {
      if (!oldest || entry.createdAt < oldest.createdAt) oldest = entry;
    }
    if (oldest) shares.delete(oldest.id);
  }

  const now = Date.now();
  const entry: ShareEntry = {
    id: newId(),
    uid: opts.uid,
    name: opts.name,
    report: opts.report,
    createdAt: now,
    expiresAt: now + TTL_MS,
  };
  shares.set(entry.id, entry);
  return entry;
}

export function getShare(id: string): ShareEntry | null {
  return shares.get(id) ?? null;
}

/** Revoke by id, but only for the account that created it. */
export function revokeShare(id: string, uid: string): boolean {
  const entry = shares.get(id);
  if (!entry || entry.uid !== uid) return false;
  shares.delete(id);
  return true;
}

export function sharesFor(uid: string): ShareEntry[] {
  sweep();
  const out: ShareEntry[] = [];
  for (const entry of shares.values()) {
    if (entry.uid === uid) out.push(entry);
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

/** Test seam. */
export function resetShareStore(): void {
  shares.clear();
}
