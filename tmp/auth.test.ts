// Tests for Supabase access-token verification (api/_lib/auth.ts).
//
// Run with:  node --experimental-strip-types tmp/auth.test.ts
//
// Identity is now an ES256 JWT signed by Supabase's asymmetric signing keys and
// verified here against the published JWKS. The properties that matter, in
// order: a token nobody signed is refused, a token signed by the right key but
// for another issuer is refused, an expired token is refused, and a genuine
// token yields the uid and email — with the whole path exercised locally via a
// generated EC key, no network.

import { verifyIdToken, bearerToken, TokenError } from "../api/_lib/auth.ts";
import { generateKeyPairSync, createSign } from "node:crypto";

// The module derives the expected issuer from SUPABASE_URL; point it at the
// same project the test tokens claim, so the strict branch is what gets tested.
process.env.SUPABASE_URL = "https://wklhiqgiayczlqihvuku.supabase.co";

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

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// --- a local P-256 key standing in for Supabase's signing key ----------------
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
// A second key that did NOT publish — the "signed by someone else" case.
const impostor = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey;
const pubJwk = publicKey.export({ format: "jwk" }) as { kty: string; crv: string; x: string; y: string };
const KID = "test-kid-0001";
const JWKS = [
  { kty: pubJwk.kty, crv: pubJwk.crv, x: pubJwk.x, y: pubJwk.y, kid: KID, use: "sig", alg: "ES256" },
];

function signToken(payload: object, headerExtra: object = {}, key = privateKey): string {
  const header = { alg: "ES256", typ: "JWT", kid: KID, ...headerExtra };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signer = createSign("sha256");
  signer.update(signingInput);
  signer.end();
  // Node emits DER; JWS wants the raw 64-byte r||s form, exactly as Supabase sends.
  const der = signer.sign(key);
  let offset = 2;
  if (der[1] & 0x80) offset += der[1] & 0x7f;
  const readInt = (): Buffer => {
    const len = der[offset + 1];
    const v = der.slice(offset + 2, offset + 2 + len);
    offset += 2 + len;
    return v;
  };
  const r = readInt();
  const s = readInt();
  const pad = (b: Buffer) => {
    let v = b;
    while (v.length > 32) v = v.slice(1); // strip DER leading zeros
    while (v.length < 32) v = Buffer.concat([Buffer.alloc(1), v]);
    return v;
  };
  const raw = Buffer.concat([pad(r), pad(s)]);
  return `${signingInput}.${b64url(raw)}`;
}

const nowSec = Math.floor(Date.now() / 1000);
const baseClaims = {
  sub: "user-abc-123",
  email: "user@example.com",
  iss: "https://wklhiqgiayczlqihvuku.supabase.co/auth/v1",
  aud: "authenticated",
  iat: nowSec - 5,
  exp: nowSec + 3600,
  role: "authenticated",
};

// ---------------------------------------------------------------------------
console.log("happy path");
const good = signToken(baseClaims);
const verified = await verifyIdToken(good, undefined, JWKS);
check("verifies its own token", Boolean(verified));
check("carries the uid from sub", verified.uid === "user-abc-123");
check("carries the email", verified.email === "user@example.com");

// ---------------------------------------------------------------------------
console.log("\nforgery and signature");
const forged = signToken({ ...baseClaims, sub: "attacker" }, {}, impostor);
check("a token signed by another key is refused", await refuses(forged));
const tampered = (() => {
  const [h, p, s] = good.split(".");
  const payload = JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
  payload.sub = "someone-else";
  return `${h}.${b64url(JSON.stringify(payload))}.${s}`;
})();
check("a tampered payload is refused", await refuses(tampered));

// ---------------------------------------------------------------------------
console.log("\nclaims");
check(
  "an expired token is refused",
  await refuses(signToken({ ...baseClaims, exp: nowSec - 120 }))
);
check(
  "a future-issued token is refused",
  await refuses(signToken({ ...baseClaims, iat: nowSec + 3600 }))
);
check(
  "a foreign issuer is refused",
  await refuses(signToken({ ...baseClaims, iss: "https://evil.example.com/auth/v1" }))
);
check(
  "a token with no sub is refused",
  await refuses(signToken({ ...baseClaims, sub: "" }))
);
check(
  "an unknown kid is refused",
  await refuses(signToken(baseClaims, { kid: "not-a-real-kid" }))
);
check("a non-ES256 token is refused", await refuses(signToken(baseClaims, { alg: "RS256" })));

// ---------------------------------------------------------------------------
console.log("\nmalformed input");
check("not a JWT", await refuses("just-a-string"));
check("two segments", await refuses("abc.def"));
check("empty token", await refuses(""));
check("unparsable payload", await refuses(`${b64url('{"alg":"ES256","kid":"x"}')}.%%%.${b64url("junk")}`));

// ---------------------------------------------------------------------------
console.log("\nbearer token extraction");
check("reads a standard header", bearerToken({ authorization: `Bearer ${good}` }) === good);
check("is case-insensitive on the scheme", bearerToken({ Authorization: `bearer ${good}` }) === good);
check("handles array headers", bearerToken({ authorization: [`Bearer ${good}`] }) === good);
check("empty when no header", bearerToken({}) === "");
check("empty on a non-bearer scheme", bearerToken({ authorization: "Basic abc" }) === "");

async function refuses(token: string): Promise<boolean> {
  try {
    await verifyIdToken(token, undefined, JWKS);
    return false;
  } catch (e) {
    return e instanceof TokenError;
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
