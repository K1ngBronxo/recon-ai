// POST /api/cve — vulnerability and outdated-dependency checks.
//
//   Body: { packages: [{ name, version, ecosystem }] }
//   200:  { findings: [...], outdated: [...], checked: n, truncated: bool }
//
// WHY THIS RUNS SERVER-SIDE
// A public proxy is needed to keep our request volume polite and cached. The
// endpoint is free, so it is rate-limited per IP rather than gated per plan.
//
// SOURCES
//   * OSV.dev (`api.osv.dev`) — Google's open vulnerability database. Free, no
//     key, covers npm, PyPI, Go, crates.io, Maven, NuGet, RubyGems, Packagist
//     and more. Queried per package via the batch endpoint.
//   * npm registry — latest version, only for npm packages, used to report
//     "outdated" separately from "vulnerable". These are different findings and
//     are never conflated.

import { rateLimit, clientIp } from "./_lib/ratelimit.js";

export const config = { runtime: "nodejs", maxDuration: 60 };

/** Bounds, so one request cannot turn into a thousand outbound lookups. */
const MAX_PACKAGES = 60;
const MAX_CONCURRENT = 8;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/** npm's ecosystem name in OSV. */
const OSV_ECOSYSTEM: Record<string, string> = {
  npm: "npm",
  pypi: "PyPI",
  pip: "PyPI",
  go: "Go",
  cargo: "crates.io",
  crates: "crates.io",
  maven: "Maven",
  nuget: "NuGet",
  rubygems: "RubyGems",
  gem: "RubyGems",
  composer: "Packagist",
  packagist: "Packagist",
};

export interface PackageQuery {
  name: string;
  version: string;
  ecosystem: string;
}

export interface Vulnerability {
  package: string;
  version: string;
  id: string;
  summary: string;
  severity: "critical" | "high" | "medium" | "low" | "unknown";
  aliases: string[];
  url?: string;
}

export interface OutdatedInfo {
  package: string;
  current: string;
  latest: string;
  majorBehind: boolean;
}

interface CacheEntry {
  at: number;
  vulnerabilities: Vulnerability[];
}
const cache = new Map<string, CacheEntry>();

/** Latest-version lookups, cached on the same terms as the OSV ones. */
interface LatestCacheEntry {
  at: number;
  info: OutdatedInfo | null;
}
const latestCache = new Map<string, LatestCacheEntry>();

function cacheKey(p: PackageQuery): string {
  return `${p.ecosystem}:${p.name}@${p.version}`;
}

/**
 * Map an OSV severity to our own scale.
 *
 * OSV expresses severity inconsistently: newer records carry a CVSS vector
 * string, older ones only a database-specific label. We read the vector when it
 * is there and fall back to the label, then to "unknown" — never to a guess.
 */
function normaliseSeverity(entry: any): Vulnerability["severity"] {
  const raw = JSON.stringify(entry?.severity ?? []).toUpperCase();
  if (raw.includes("CRITICAL")) return "critical";
  if (raw.includes("HIGH")) return "high";
  if (raw.includes("MODERATE") || raw.includes("MEDIUM")) return "medium";
  if (raw.includes("LOW")) return "low";

  // Fall back to the database's own label.
  const label = String(entry?.database_specific?.severity || "").toUpperCase();
  if (label.includes("CRITICAL")) return "critical";
  if (label.includes("HIGH")) return "high";
  if (label.includes("MODERATE") || label.includes("MEDIUM")) return "medium";
  if (label.includes("LOW")) return "low";
  return "unknown";
}

/** Run an array of tasks with a concurrency cap. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * The outcome of one OSV query.
 *
 * `ok` is not decoration. An empty `vulnerabilities` array means one of two very
 * different things — "OSV has no advisory for this package" or "we never got an
 * answer" — and the two must not be collapsed, because the caller reports the
 * first to the customer as "no advisory found". It is also what decides whether
 * the result is cacheable.
 */
interface OsvResult {
  vulnerabilities: Vulnerability[];
  ok: boolean;
}

/** Query OSV for one package. A failed lookup reports `ok: false` rather than an
 *  empty result, so it is neither shown as "clear" nor cached. */
async function lookupOSV(p: PackageQuery): Promise<OsvResult> {
  const key = cacheKey(p);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { vulnerabilities: hit.vulnerabilities, ok: true };

  const ecosystem = OSV_ECOSYSTEM[p.ecosystem.toLowerCase()] ?? p.ecosystem;

  try {
    const res = await fetch("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ package: { name: p.name, ecosystem }, version: p.version }),
    });
    // A non-OK response is a failure, not an answer. Falling through to the
    // cache write below used to record "no vulnerabilities" for six hours off
    // the back of one 429 or 500 from OSV — a transient blip converted into a
    // confident all-clear for every user of that warm instance.
    if (!res.ok) return { vulnerabilities: [], ok: false };

    const json: any = await res.json().catch(() => null);
    if (!json || typeof json !== "object") return { vulnerabilities: [], ok: false };

    const vulns: any[] = Array.isArray(json.vulns) ? json.vulns : [];
    const vulnerabilities = vulns.slice(0, 25).map((v) => ({
      package: p.name,
      version: p.version,
      id: String(v?.id || "UNKNOWN"),
      summary: String(v?.summary || v?.details || "No summary provided.").slice(0, 400),
      severity: normaliseSeverity(v),
      aliases: Array.isArray(v?.aliases) ? v.aliases.slice(0, 6).map(String) : [],
      url: typeof v?.id === "string" ? `https://osv.dev/vulnerability/${v.id}` : undefined,
    }));

    cache.set(key, { at: Date.now(), vulnerabilities });
    return { vulnerabilities, ok: true };
  } catch {
    return { vulnerabilities: [], ok: false };
  }
}

/** Latest published version, npm only. */
async function lookupLatest(p: PackageQuery): Promise<OutdatedInfo | null> {
  if (p.ecosystem.toLowerCase() !== "npm") return null;

  const key = cacheKey(p);
  const hit = latestCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.info;

  try {
    const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(p.name)}/latest`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const json: any = await res.json().catch(() => null);
    const latest = typeof json?.version === "string" ? json.version : "";
    if (!latest || latest === p.version) {
      latestCache.set(key, { at: Date.now(), info: null });
      return null;
    }

    const major = (v: string) => Number(String(v).replace(/^[^\d]*/, "").split(".")[0]);
    const info: OutdatedInfo = {
      package: p.name,
      current: p.version,
      latest,
      majorBehind: Number.isFinite(major(latest)) && Number.isFinite(major(p.version)) && major(latest) > major(p.version),
    };
    // Cached for the same reason OSV is: this endpoint fans out to a public
    // registry we do not own, and the whole point of proxying it server-side is
    // to keep our request volume polite.
    latestCache.set(key, { at: Date.now(), info });
    return info;
  } catch {
    return null;
  }
}

function sanitisePackages(input: unknown): PackageQuery[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: PackageQuery[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const r: any = raw;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 200) : "";
    const version = typeof r.version === "string" ? r.version.trim().slice(0, 80) : "";
    const ecosystem = typeof r.ecosystem === "string" ? r.ecosystem.trim().slice(0, 40) : "npm";
    if (!name || !version) continue;
    // A version like "^1.2.3" or "~1.0.0" is a range, not a point release; OSV
    // needs something concrete, so strip the range punctuation.
    const concrete = version.replace(/^[\^~>=<\s]+/, "").split(" ")[0].split("||")[0].trim();
    if (!concrete || concrete === "*" || concrete.toLowerCase() === "latest") continue;

    const key = `${ecosystem}:${name}@${concrete}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, version: concrete, ecosystem });
    if (out.length >= MAX_PACKAGES) break;
  }
  return out;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Use POST." });
  }

  // The lookups below fan out to OSV.dev and the npm registry, so the endpoint
  // is capped per IP — this bounds OUR outbound volume, independent of which
  // format the request arrives in.
  const limited = rateLimit(`cve:${clientIp(req.headers || {}, req.socket?.remoteAddress)}`, { max: 20, windowMs: 60_000 });
  if (!limited.allowed) {
    res.setHeader("Retry-After", String(limited.retryAfterSeconds));
    return res.status(429).json({ message: "Too many dependency checks. Wait a minute and try again." });
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ message: "Request body must be JSON." });
    }
  }

  const all = Array.isArray(body?.packages) ? body.packages : [];
  const packages = sanitisePackages(all);
  if (!packages.length) {
    return res.status(400).json({
      message: "No checkable packages were supplied. Pinned versions are required (a range like ^1.2.3 cannot be checked).",
    });
  }

  const [vulnResults, latestResults] = await Promise.all([
    mapLimited(packages, MAX_CONCURRENT, lookupOSV),
    mapLimited(packages, MAX_CONCURRENT, lookupLatest),
  ]);

  // Highest severity first, so the UI does not have to re-sort.
  const order: Record<Vulnerability["severity"], number> = { critical: 0, high: 1, medium: 2, low: 3, unknown: 4 };
  const findings = vulnResults.flatMap((r) => r.vulnerabilities).sort((a, b) => order[a.severity] - order[b.severity]);
  const outdated = latestResults.filter((x): x is OutdatedInfo => x !== null);

  // Coverage is reported honestly: a package OSV has no data for is "not found",
  // not "safe" — and a package we could not reach is neither, so it is listed
  // separately instead of being counted as clear.
  const packagesWithVulns = new Set(findings.map((f) => f.package));
  const unchecked = packages.filter((p, i) => !vulnResults[i]?.ok).map((p) => p.name);
  const uncheckedSet = new Set(unchecked);
  const clear = packages
    .filter((p) => !packagesWithVulns.has(p.name) && !uncheckedSet.has(p.name))
    .map((p) => p.name);

  return res.status(200).json({
    checked: packages.length,
    truncated: Array.isArray(all) && all.length > packages.length,
    findings,
    outdated,
    clear,
    /** Packages whose lookup failed — neither vulnerable nor confirmed clear. */
    unchecked,
    counts: {
      critical: findings.filter((f) => f.severity === "critical").length,
      high: findings.filter((f) => f.severity === "high").length,
      medium: findings.filter((f) => f.severity === "medium").length,
      low: findings.filter((f) => f.severity === "low").length,
    },
    note: unchecked.length
      ? `Vulnerability data is from OSV.dev. Absence of a finding is not proof of safety, and ${unchecked.length} package${unchecked.length === 1 ? " could" : "s could"} not be looked up this pass — retry to check ${unchecked.length === 1 ? "it" : "them"}.`
      : "Vulnerability data is from OSV.dev. Absence of a finding is not proof of safety.",
  });
}
