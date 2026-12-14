// Resolving "who is calling" for a serverless request.
//
// The app is free, so there is no plan or entitlement to resolve: identity is
// exactly the Supabase access token the browser sends. Share-link management is
// the only endpoint that needs it.

import { bearerToken, verifyIdToken, TokenError } from "./auth.js";

export interface RequestIdentity {
  uid: string;
  email?: string;
}

export class AuthError extends Error {
  readonly status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

/** Resolve the caller, or throw `AuthError` when no valid token is present. */
export async function resolveIdentity(headers: Record<string, any>): Promise<RequestIdentity> {
  const token = bearerToken(headers);
  if (!token) throw new AuthError("Sign in to continue.", 401);

  try {
    const claims = await verifyIdToken(token);
    return { uid: claims.uid, email: claims.email };
  } catch (e) {
    if (e instanceof TokenError) throw new AuthError(e.message, e.status);
    throw new AuthError("Could not verify your session. Sign in again.", 401);
  }
}
