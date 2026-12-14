// Shareable read-only report links.
//
//   POST /api/share  { action: "create", report }  → { id, url, expiresAt }
//   POST /api/share  { action: "revoke", id }
//   GET  /api/share?id=<id>                        → the stored report
//
// A share link is a PUBLIC, unauthenticated URL, so this endpoint treats it as
// hostile input from both ends:
//   * creating one requires a signed-in account, so links can be listed and
//     revoked by their owner;
//   * the stored payload is size-bounded and normalised, so a link cannot be
//     used to serve arbitrary content from our domain;
//   * ids are cryptographically random, not sequential;
//   * links expire;
//   * only the owner can revoke.
//
// Storage is in-process, like the rest of `api/`. That means a link can stop
// resolving after a cold start. `_lib/shareStore.ts` documents the swap to a
// durable backend and is the same change needed for the rate limiter.

import { resolveIdentity, AuthError, type RequestIdentity } from "./_lib/requestAuth.js";
import { rateLimit } from "./_lib/ratelimit.js";
import { createShare, getShare, revokeShare, sharesFor } from "./_lib/shareStore.js";

export const config = { runtime: "nodejs", maxDuration: 30 };

/** A shared report is a summary, not a database dump. 512 KB is generous. */
const MAX_REPORT_BYTES = 512 * 1024;

/** Ceiling on active links per account, so one account cannot fill the store. */
const MAX_SHARES_PER_USER = 100;

export default async function handler(req: any, res: any) {
  // --- Read path: GET is public by design ---------------------------------
  if (req.method === "GET") {
    const id = typeof req.query?.id === "string" ? req.query.id.trim() : "";
    if (!id) return res.status(400).json({ message: "A share id is required." });

    const entry = getShare(id);
    if (!entry) {
      return res.status(404).json({
        message: "That report link is not available. It may have expired, or the server may have restarted.",
      });
    }
    if (entry.expiresAt < Date.now()) {
      // Internal cleanup: the owner is known from the entry itself.
      revokeShare(id, entry.uid);
      return res.status(410).json({ message: "That report link has expired." });
    }

    // Cacheable but never indexed: a share link is unlisted, not public content.
    res.setHeader("Cache-Control", "private, max-age=60");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return res.status(200).json({
      report: entry.report,
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
      readOnly: true,
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ message: "Use GET or POST." });
  }

  let identity: RequestIdentity;
  try {
    identity = await resolveIdentity(req.headers || {});
  } catch (e) {
    if (e instanceof AuthError) return res.status(e.status).json({ message: e.message });
    return res.status(401).json({ message: "Sign in to manage share links." });
  }

  const limited = rateLimit(`share:${identity.uid}`, { max: 30, windowMs: 60_000 });
  if (!limited.allowed) {
    res.setHeader("Retry-After", String(limited.retryAfterSeconds));
    return res.status(429).json({ message: "Too many share-link requests. Wait a minute and try again." });
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ message: "Request body must be JSON." });
    }
  }
  if (!body || typeof body !== "object") {
    return res.status(400).json({ message: "Request body must be a JSON object." });
  }

  if (body.action === "revoke") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return res.status(400).json({ message: "A share id is required." });
    const ok = revokeShare(id, identity.uid);
    if (!ok) return res.status(404).json({ message: "No such share link on your account." });
    return res.status(200).json({ revoked: true });
  }

  if (body.action === "list") {
    return res.status(200).json({
      shares: sharesFor(identity.uid).map((s) => ({
        id: s.id,
        name: s.name,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
    });
  }

  if (body.action !== "create") {
    return res.status(400).json({ message: "Unknown action. Use create, revoke or list." });
  }

  const report = body.report;
  if (!report || typeof report !== "object") {
    return res.status(400).json({ message: "A report object is required." });
  }

  let serialised: string;
  try {
    serialised = JSON.stringify(report);
  } catch {
    return res.status(400).json({ message: "That report could not be serialised." });
  }
  if (serialised.length > MAX_REPORT_BYTES) {
    return res.status(413).json({
      message: `That report is too large to share (${Math.round(serialised.length / 1024)} KB, limit ${MAX_REPORT_BYTES / 1024} KB).`,
    });
  }

  const existing = sharesFor(identity.uid);
  if (existing.length >= MAX_SHARES_PER_USER) {
    return res.status(409).json({
      message: `You already have ${MAX_SHARES_PER_USER} active share links. Revoke one to create another.`,
    });
  }

  const name = typeof body.name === "string" ? body.name.slice(0, 120) : "Report";
  const created = createShare({ uid: identity.uid, name, report });

  const origin = safeOrigin(req.headers?.origin, req.headers?.host);
  return res.status(201).json({
    id: created.id,
    url: `${origin}/r/${created.id}`,
    createdAt: created.createdAt,
    expiresAt: created.expiresAt,
  });
}

/** Build an absolute URL from the request, preferring the configured public origin. */
function safeOrigin(originHeader: unknown, hostHeader: unknown): string {
  const configured = process.env.PUBLIC_APP_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      /* fall through */
    }
  }
  const host = String(hostHeader || "").split(",")[0].trim();
  if (host) return `https://${host}`;
  const origin = String(originHeader || "").trim();
  return origin || "";
}
