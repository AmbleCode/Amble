import { z } from "zod";
import type { AccountAccessPolicy, AccountApp } from "./policy.js";
import type { AccountAccessStore } from "./store.js";

/** A live account session the fixed service verified. Never derived from a request field here. */
export interface VerifiedAccountSession {
  readonly userId: string;
  readonly sessionId: string;
}

/** Resolves a client-presented token through the fixed account service; the token is never stored. */
export type AccountSessionVerifier = (
  accessToken: string,
  signal: AbortSignal,
) => Promise<VerifiedAccountSession>;

/** Owner/development authority or app-only authority for exactly these apps.
 * "tester" is the existing internal app-user role value; it grants no development authority. */
export interface AdmittedAccountSession {
  readonly role: "owner" | "tester";
  readonly hostId: string;
  readonly accountId: string;
  readonly sessionId: string;
  readonly apps: readonly AccountApp[];
}

interface Dependencies {
  /** Selected host storage. Only the live read decision is reachable from this seam. */
  store: Pick<AccountAccessStore, "resolve"> | null;
  verify: AccountSessionVerifier | null;
  /** Live original-grant recheck, including target and revocation. */
  allowsTesterGrant: AccountAccessPolicy["allowsTesterGrant"];
}

const VerifiedSession = z
  .object({ userId: z.string().uuid(), sessionId: z.string().uuid() })
  .strict();

/**
 * Identity resolution only: bounded, abortable and never stored. Exposed for
 * flows that must establish the verified account before any app decision
 * (app-user association), where the authorizer's empty-app refusal does not apply.
 */
export function createAccountSessionResolver(deps: { verify: AccountSessionVerifier | null }) {
  return async (accessToken: string, signal: AbortSignal): Promise<VerifiedAccountSession> => {
    if (!deps.verify) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
    if (!accessToken || signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
    let verified: VerifiedAccountSession;
    try {
      verified = await deps.verify(accessToken, signal);
    } catch (error) {
      throw new Error("ACCOUNT_AUTH_REQUIRED", { cause: error });
    }
    if (signal.aborted || !VerifiedSession.safeParse(verified).success)
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    return Object.freeze({ userId: verified.userId, sessionId: verified.sessionId });
  };
}

/**
 * Host-authoritative account admission. A verified session resolves through the
 * persisted store on every call, so owner binding, stable app identity and live
 * grant revocation are rechecked at admission. This seam accepts no client-supplied
 * role or ownership, creates no grants and persists no token.
 */
export function createAccountSessionAuthorizer(
  deps: Dependencies,
): (accessToken: string, signal: AbortSignal) => Promise<AdmittedAccountSession> {
  const resolveSession = createAccountSessionResolver({ verify: deps.verify });
  return async (accessToken, signal) => {
    if (!deps.store || !deps.verify) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
    const verified = await resolveSession(accessToken, signal);
    const restored = deps.store.resolve(verified.userId, deps.allowsTesterGrant);
    // An app user with no surviving app has no authority: unknown, mismatched,
    // revoked and changed-app-ID sessions all resolve to an empty app list.
    if (restored.role === "tester" && restored.apps.length === 0)
      throw new Error("ACCOUNT_ACCESS_DENIED");
    return Object.freeze({
      role: restored.role,
      hostId: restored.hostId,
      accountId: verified.userId,
      sessionId: verified.sessionId,
      apps: Object.freeze(restored.apps.map((app) => Object.freeze({ ...app }))),
    });
  };
}

export type AccountSessionAuthorizer = ReturnType<typeof createAccountSessionAuthorizer>;
