import type {
  AccountListSyncRequest,
  AccountListSyncResponse,
} from "@getpaseo/protocol/account-list-sync";
import { ACCOUNT_SYNC_LIMIT } from "../../../integrations/supabase/account-list-sync.js";

interface Identity {
  userId: string;
  generation: number;
  accessToken: string;
  signal: AbortSignal;
}

/**
 * Codes Main forwards verbatim. A capacity refusal is permanent for the account, so the
 * renderer must be able to tell it from a transient fault; every other failure keeps the
 * single generic code so no service text can reach the renderer.
 */
const FORWARDED = new Set<string>([ACCOUNT_SYNC_LIMIT]);

/** The authorization code Main raises from its own verified identity, never from a body. */
const AUTH_REQUIRED = "ACCOUNT_AUTH_REQUIRED";

/**
 * Project an exchange failure onto a code the renderer may see.
 *
 * `ACCOUNT_AUTH_REQUIRED` takes precedence over everything, including capacity: it is
 * raised only by Main's own identity binding, never by a service body, so a renderer that
 * sees it learns its session stopped being authorized. `ACCOUNT_SYNC_LIMIT` is forwarded as
 * a bare code. Everything else becomes the single generic refusal.
 *
 * The input is never attached, here or by the caller: these errors cross to the renderer
 * and into diagnostics, so retaining the original would let service text or an identifier
 * escape through `cause`.
 */
export function accountListSyncFailure(error: unknown): Error {
  if (error instanceof Error && error.message === AUTH_REQUIRED) return new Error(AUTH_REQUIRED);
  if (error instanceof Error && FORWARDED.has(error.message)) return new Error(ACCOUNT_SYNC_LIMIT);
  return new Error("ACCOUNT_SYNC_UNAVAILABLE");
}
export function createAccountListSyncHandler(deps: {
  trusted(event: unknown): boolean;
  identity(): Identity | null;
  current(identity: Identity): boolean;
  exchange:
    | ((request: AccountListSyncRequest, identity: Identity) => Promise<AccountListSyncResponse>)
    | null;
}) {
  return async (event: unknown, input: AccountListSyncRequest) => {
    if (!deps.trusted(event)) throw new Error(AUTH_REQUIRED);
    const identity = deps.identity();
    if (!identity || input?.userId !== identity.userId) throw new Error(AUTH_REQUIRED);
    if (!deps.exchange) throw new Error("ACCOUNT_SYNC_UNAVAILABLE");
    // Settle to a code rather than propagating the thrown error, so the failure value is
    // outside any catch scope and never becomes error metadata.
    const outcome = await deps
      .exchange(input, identity)
      .then((value) => ({ ok: true as const, value }))
      .catch((error: unknown) => ({ ok: false as const, error }));
    // Re-check authority before projecting a failure. A capacity refusal that arrives
    // after an account switch, sign-out or revocation is an authorization outcome, and
    // reporting it as capacity would tell the renderer its lists are merely full.
    if (!outcome.ok) {
      if (!deps.current(identity)) throw new Error(AUTH_REQUIRED);
      throw accountListSyncFailure(outcome.error);
    }
    const result = outcome.value;
    // A successful exchange is still fenced: a retired session or another account's
    // response is an authorization denial, not a transient fault.
    if (!deps.current(identity) || result.userId !== identity.userId)
      throw new Error(AUTH_REQUIRED);
    return result;
  };
}
