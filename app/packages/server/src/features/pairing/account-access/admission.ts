import type { AccountSessionAuthorizer, AdmittedAccountSession } from "./session-authorizer.js";

/**
 * Adapts the host-authoritative account decision to the owner admission verifier
 * contract used by `amble.owner.account`. The decision runs on every admission, so
 * owner binding, stable app identity and live grant revocation are rechecked
 * before any enrollment. An app user (role "tester") is refused here: app-only
 * admission needs a wire response this host does not have yet, so it fails closed
 * at the owner surface.
 */
export function createOwnerSessionVerifier(deps: {
  sessions: AccountSessionAuthorizer;
  /** Refresh the host-owned app list from live approved devices before resolving. */
  syncApps?: () => void;
}): (accessToken: string, signal: AbortSignal) => Promise<{ userId: string; sessionId: string }> {
  return async (accessToken, signal) => {
    deps.syncApps?.();
    let admitted: AdmittedAccountSession;
    try {
      admitted = await deps.sessions(accessToken, signal);
    } catch (error) {
      throw new Error("OWNER_ACCOUNT_DENIED", { cause: error });
    }
    if (admitted.role !== "owner") throw new Error("OWNER_ACCOUNT_DENIED");
    return { userId: admitted.accountId, sessionId: admitted.sessionId };
  };
}
