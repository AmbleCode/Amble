import type { CloudSubscriptionEntitlement } from "./cloud-entitlement.js";

/** The in-process account bearer the host holds, if any. Structurally matches
 * `HostAccountAccessTokenSource`; the token is never logged or serialized here. */
export interface HostAccountTokenSource {
  current(): { readonly token: string } | null;
}

export interface HostCloudEntitlementGateOptions {
  /** Host's verified tier (late bound). The Amble AI tier includes Cloud. */
  tier(): string | null | undefined;
  /** Absent means the host holds no account token, so only the tier can qualify. */
  tokens?: HostAccountTokenSource;
  /** `createSupabaseCloudEntitlementReader(...)`, absent when account access is unconfigured. */
  read?: (accessToken: string) => Promise<CloudSubscriptionEntitlement>;
  now?: () => number;
  /** Positive answers are cached this long; negatives and failures for a fraction of it. */
  ttlMs?: number;
}

const POSITIVE_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 15_000;

/**
 * Host-side answer to "may this host run a bot cloud desktop?". Qualifies on the verified
 * Amble AI tier, or on an active Amble Cloud entitlement (the $15 add-on) read with the
 * host account's own token. Anything unverifiable denies. Results are cached briefly and the
 * cache is keyed by the token so an account change never reuses another account's answer.
 */
export function createHostCloudEntitlementGate(options: HostCloudEntitlementGateOptions) {
  const now = options.now ?? Date.now;
  const positiveTtl = options.ttlMs ?? POSITIVE_TTL_MS;
  let cached: { token: string; allowed: boolean; until: number } | null = null;
  let inflight: { token: string; promise: Promise<boolean> } | null = null;

  async function lookup(token: string): Promise<boolean> {
    try {
      const entitlement = await options.read!(token);
      const allowed =
        entitlement.active && entitlement.validUntil !== null && entitlement.validUntil > now();
      cached = {
        token,
        allowed,
        until:
          now() +
          (allowed
            ? Math.min(positiveTtl, (entitlement.validUntil ?? 0) - now())
            : NEGATIVE_TTL_MS),
      };
      return allowed;
    } catch {
      cached = { token, allowed: false, until: now() + NEGATIVE_TTL_MS };
      return false;
    }
  }

  return async function hasCloudEntitlement(): Promise<boolean> {
    if (options.tier() === "ai") return true;
    const token = options.tokens?.current()?.token;
    if (!token || !options.read) return false;
    if (cached && cached.token === token && cached.until > now()) return cached.allowed;
    if (inflight?.token === token) return inflight.promise;
    const promise = lookup(token).finally(() => {
      if (inflight?.promise === promise) inflight = null;
    });
    inflight = { token, promise };
    return promise;
  };
}
