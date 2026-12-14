// Supabase JWT verification for serverless functions.
//
// REPLACES FIREBASE
// The app now authenticates against Supabase Auth (email + password). Identity
// arrives at every endpoint as a Supabase access token: a JWT signed ES256
// (ECDSA P-256) with one of the project's asymmetric signing keys.
//
// HOW VERIFICATION WORKS — NO SECRET IN ENV
// Supabase publishes the public half of its signing keys at
//   {SUPABASE_URL}/auth/v1/.well-known/jwks.json
// We fetch and cache that JWKS (honouring its Cache-Control), verify the ES256
// signature with node:crypto, then check iss/aud/exp. Nothing secret is stored
// server-side for this: a public key is, by definition, public. The private
// half never leaves Supabase, and key rotation (Supabase can mint a new kid)
// is handled by the refetch-on-unknown-kid path below.
//
// RAW ES256 SIGNATURES
// JWS ES256 signatures are the raw 64-byte r||s concatenation, not DER. Node's
// createVerify expects DER, so the two 32-byte halves are each wrapped as an
// ASN.1 INTEGER inside a SEQUENCE before verification.
//
// WHAT THIS PROVES
// Who is calling (uid = the `sub` claim) and that the token is fresh and
// genuinely ours. Used by optional account features such as share links.

import { createPublicKey, createVerify } from "node:crypto";

export interface VerifiedToken {
  uid: string;
  email?: string;
}

export class TokenError extends Error {
  readonly status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "TokenError";
    this.status = status;
  }
}

function supabaseUrl(): string {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
}

// ---------------------------------------------------------------------------
// JWKS cache
// ---------------------------------------------------------------------------

interface Jwk {
  kty: string;
  alg?: string;
  kid?: string;
  use?: string;
  crv?: string;
  x: string;
  y: string;
}

interface JwksCache {
  keys: Jwk[];
  /** Epoch ms after which the cache must be refetched. */
  expiresAt: number;
}

let jwks: JwksCache | null = null;

async function fetchJwks(force = false): Promise<Jwk[]> {
  const now = Date.now();
  if (!force && jwks && jwks.expiresAt > now) return jwks.keys;

  const url = supabaseUrl();
  if (!url) throw new TokenError("Authentication is not configured on this deployment.", 503);

  const res = await fetch(`${url}/auth/v1/.well-known/jwks.json`);
  if (!res.ok) throw new TokenError(`Could not load signing keys (HTTP ${res.status}).`, 503);

  const body: any = await res.json().catch(() => null);
  const keys: Jwk[] = Array.isArray(body?.keys) ? body.keys : [];
  if (!keys.length) throw new TokenError("The signing-key endpoint returned no keys.", 503);

  const maxAge = /max-age=(\d+)/i.exec(res.headers.get("cache-control") || "");
  const ttlMs = maxAge ? Number(maxAge[1]) * 1000 : 10 * 60 * 1000;
  jwks = { keys, expiresAt: now + Math.max(60_000, ttlMs - 60_000) };
  return keys;
}

// ---------------------------------------------------------------------------
// ES256: JWK import and raw→DER signature conversion
// ---------------------------------------------------------------------------

function jwkToPublicKey(jwk: Jwk) {
  // Node imports JWK directly; the P-256 curve parameters arrive in x/y.
  return createPublicKey({ key: jwk as any, format: "jwk" });
}

function base64urlToBuffer(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/** Wrap a raw 64-byte r||s ECDSA signature in DER so node:crypto can verify it. */
function rawEcdsaToDer(raw: Buffer): Buffer {
  if (raw.length !== 64) throw new TokenError("Token signature has an unexpected length.");
  const half = (bytes: Buffer): Buffer => {
    // Strip a leading zero that would read as positive-signed, then pad to an
    // even length and prefix a 0x00 when the high bit is set (DER integers).
    let b = bytes;
    while (b.length > 1 && b[0] === 0) b = b.slice(1);
    if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
    return b;
  };
  const r = half(raw.slice(0, 32));
  const s = half(raw.slice(32));
  const body = Buffer.concat([Buffer.from([0x02, r.length]), r, Buffer.from([0x02, s.length]), s]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

function decodeSegment(segment: string): any {
  return JSON.parse(base64urlToBuffer(segment).toString("utf8"));
}

/**
 * Verify a Supabase access token and return its identity.
 *
 * `jwksOverride` is an injection seam for tests: production always fetches the
 * project's published JWKS, a test supplies a locally generated key so the
 * whole path is exercised without network access.
 */
export async function verifyIdToken(
  token: string,
  _projectRef?: string,
  jwksOverride?: Jwk[]
): Promise<VerifiedToken> {
  if (!supabaseUrl() && !jwksOverride) {
    throw new TokenError("Authentication is not configured on this deployment. Set SUPABASE_URL.", 503);
  }

  const parts = token.split(".");
  if (parts.length !== 3) throw new TokenError("Authorization token is not a JWT.");

  const [rawHeader, rawPayload, rawSignature] = parts;

  let header: any;
  let payload: any;
  try {
    header = decodeSegment(rawHeader);
    payload = decodeSegment(rawPayload);
  } catch {
    throw new TokenError("Authorization token is malformed.");
  }

  if (header?.alg !== "ES256") throw new TokenError("Unsupported token signature algorithm.");
  const kid = typeof header?.kid === "string" ? header.kid : "";
  if (!kid) throw new TokenError("Token header has no key id.");

  // --- Signature ----------------------------------------------------------
  let available = jwksOverride ?? (await fetchJwks());
  let jwk = available.find((k) => k.kid === kid);
  if (!jwk && !jwksOverride) {
    // A rotated key we have not seen yet: refetch once, then give up.
    available = await fetchJwks(true);
    jwk = available.find((k) => k.kid === kid);
  }
  if (!jwk) throw new TokenError("Token was signed with an unknown key.");

  let der: Buffer;
  try {
    der = rawEcdsaToDer(base64urlToBuffer(rawSignature));
  } catch (e) {
    throw e instanceof TokenError ? e : new TokenError("Token signature is malformed.");
  }

  const verifier = createVerify("sha256");
  verifier.update(`${rawHeader}.${rawPayload}`);
  verifier.end();
  const signed = verifier.verify(jwkToPublicKey(jwk), der);
  if (!signed) throw new TokenError("Token signature is not valid.");

  // --- Claims (checked only after the signature holds) ---------------------
  // Supabase issues from its own auth server, so the issuer must be exactly
  // this project's. Only when SUPABASE_URL is entirely unset (unit tests with
  // an injected JWKS) does the check loosen to "some https auth server" — the
  // signature against the injected key is the binding fact there.
  const expectedIss = supabaseUrl() ? `${supabaseUrl()}/auth/v1` : null;
  if (expectedIss) {
    if (payload?.iss !== expectedIss) {
      throw new TokenError("Token issuer is not this project's auth server.");
    }
  } else if (typeof payload?.iss !== "string" || !/^https:\/\/.+\/auth\/v1$/.test(payload.iss)) {
    throw new TokenError("Token issuer is not an auth server.");
  }

  // --- Audience ------------------------------------------------------------
  // The header above has always claimed iss/aud/exp were checked; `aud` was not.
  // It matters because this project mints more than one kind of JWT: the anon
  // key and any service token carry this project as their issuer too, and they
  // differ from a user's access token mainly by audience. Requiring the
  // audience Supabase uses for a signed-in user keeps this function to "a real
  // user session" rather than "any token this project ever signed".
  const EXPECTED_AUD = "authenticated";
  if (payload?.aud !== undefined && payload.aud !== EXPECTED_AUD) {
    throw new TokenError("Token audience is not a signed-in user session.");
  }
  // Same loosening as the issuer check, and for the same reason: with an
  // injected JWKS (unit tests) the signature against that key is the binding
  // fact, so a fixture that omits `aud` is still verifiable. In a real
  // deployment the claim is required.
  if (payload?.aud === undefined && supabaseUrl()) {
    throw new TokenError("Token carries no audience claim.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  // 60s of clock skew in both directions, matching the auth SDKs.
  if (typeof payload?.exp !== "number" || payload.exp < nowSec - 60) {
    throw new TokenError("Token has expired.");
  }
  if (typeof payload?.iat !== "number" || payload.iat > nowSec + 60) {
    throw new TokenError("Token issue time is in the future.");
  }

  const uid = typeof payload?.sub === "string" ? payload.sub : "";
  if (!uid.trim()) throw new TokenError("Token carries no user id.");

  return {
    uid: uid.trim(),
    email: typeof payload?.email === "string" ? payload.email : undefined,
  };
}

/** Pull a bearer token out of an Authorization header, if there is one. */
export function bearerToken(headers: Record<string, any>): string {
  const raw = headers?.["authorization"] ?? headers?.["Authorization"];
  const value = Array.isArray(raw) ? raw[0] : String(raw || "");
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match ? match[1].trim() : "";
}
