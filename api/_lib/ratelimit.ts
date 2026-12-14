// Shared per-IP sliding-window rate limiter for serverless endpoints.
//
// WHY ONE MODULE
// Multiple endpoints need the same burst protection — /api/cve (outbound OSV
// lookups) and /api/share (share-link management). Keeping one Map-and-window
// implementation avoids subtly different semantics across routes.
//
// HONEST LIMITS
// The counter is in-process, like every counter in this project: it caps bursts
// per warm instance, not a global budget. That is still meaningful — burst
// abuse is the cheap-accounts attack shape — but it is not a distributed
// firewall. Vercel's own DDoS protection sits in front of the deployment.
//
// KEEP IT BOUNDED
// The map is trimmed whenever it exceeds `maxEntries`, evicting the oldest
// windows first. A clear-everything approach would let an attacker flush their
// own counters; oldest-first eviction keeps the map bounded without that hole.

interface Window {
  count: number;
  windowStart: number;
}

const buckets = new Map<string, Window>();

export interface RateLimitOptions {
  /** Requests allowed per window. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Maximum tracked IPs before eviction. Default 5000. */
  maxEntries?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Requests remaining in the current window, when allowed. */
  remaining: number;
  /** Seconds until the window resets, when blocked. */
  retryAfterSeconds: number;
}

/**
 * Consume one request from `key`'s window. Pure and side-effecting by design:
 * call it exactly once per request, early, before any expensive work.
 */
export function rateLimit(key: string, opts: RateLimitOptions, now = Date.now()): RateLimitResult {
  const maxEntries = opts.maxEntries ?? 5000;
  if (buckets.size > maxEntries) {
    // Oldest windows first; a fresh window's owner is usually mid-traffic and
    // worth keeping over a stale entry.
    const entries = [...buckets.entries()].sort((a, b) => a[1].windowStart - b[1].windowStart);
    for (const [k] of entries.slice(0, Math.floor(maxEntries / 4))) buckets.delete(k);
  }

  const entry = buckets.get(key);
  if (!entry || now - entry.windowStart > opts.windowMs) {
    buckets.set(key, { count: 1, windowStart: now });
    return { allowed: true, remaining: opts.max - 1, retryAfterSeconds: 0 };
  }

  entry.count += 1;
  if (entry.count > opts.max) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.windowStart + opts.windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  return { allowed: true, remaining: opts.max - entry.count, retryAfterSeconds: 0 };
}

/** The best-effort client IP from Vercel's forwarding headers. */
export function clientIp(headers: Record<string, any>, socketAddress?: string): string {
  const xff = headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  const real = headers?.["x-real-ip"];
  if (typeof real === "string" && real.trim()) return real.trim();
  return String(socketAddress || "unknown");
}

/** Test seam: clear all buckets. */
export function resetRateLimits(): void {
  buckets.clear();
}
