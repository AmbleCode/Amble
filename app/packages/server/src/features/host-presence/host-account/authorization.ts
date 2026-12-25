/**
 * Short-lived account authorization of the host owner, held in the daemon's memory.
 *
 * The trusted account boundary installs the signed-in user's Supabase access token
 * here: the desktop main process over the local-owner channel, or a headless host
 * in-process from its host-account refresher. It is read by the host Cloud entitlement
 * gate (Amble Cloud is a Pro feature and the gate re-verifies the entitlement
 * server-side). It was previously named for the removed Amble AI lease; the holder is
 * unchanged and no hosted-inference code reads it any more.
 *
 * The token and the account host UUID are held in memory only: never persisted, never
 * logged, and never sent over the WebSocket protocol. It grants the daemon no more
 * authority than the user already has. Without an installed token the Cloud gate
 * fails closed. A stale token is dropped after `maxAgeMs` so a long-idle daemon cannot
 * keep presenting authority the account boundary stopped renewing.
 */

export const HOST_ACCOUNT_AUTHORIZATION_MAX_AGE_MS = 60 * 60_000;

const MAX_TOKEN_LENGTH = 8192;
const MIN_TOKEN_LENGTH = 32;
/** Supabase access tokens are JWTs: three base64url segments. */
const ACCESS_TOKEN = /^[A-Za-z0-9_-]{8,4096}\.[A-Za-z0-9_-]{8,4096}\.[A-Za-z0-9_-]{8,4096}$/;
const SUBJECT = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$/;
/** The account RPCs key the host on a UUID, not the daemon's `srv_...` id. */
const HOST_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export interface HostAccountAccess {
  /** Opaque account bearer. Never logged or serialized. */
  readonly token: string;
  /** Account subject the token belongs to, as delivered by the account boundary. */
  readonly subject: string;
  /**
   * The account host id (`amble_private.hosts.id`) the bearer is bound to. The
   * lease function and its RPCs key on this UUID, so it must be the account host
   * id, never the daemon's `srv_...` server id. Null until an installer supplies
   * it; callers fall back to the configured host id.
   */
  readonly hostId: string | null;
}

export interface HostAccountAccessTokenSource {
  current(): HostAccountAccess | null;
}

export interface HostAccountAuthorizationOptions {
  now?: () => number;
  maxAgeMs?: number;
}

export function createHostAccountAuthorization(options: HostAccountAuthorizationOptions = {}) {
  const now = options.now ?? Date.now;
  const maxAgeMs = options.maxAgeMs ?? HOST_ACCOUNT_AUTHORIZATION_MAX_AGE_MS;
  let active: { token: string; subject: string; hostId: string | null; expiresAt: number } | null =
    null;
  let authorityGeneration = 0;
  let identity: { subject: string; hostId: string | null } | null = null;

  function current(): HostAccountAccess | null {
    if (active && active.expiresAt <= now()) {
      active = null;
      return null;
    }
    return active ? { token: active.token, subject: active.subject, hostId: active.hostId } : null;
  }

  return {
    current,
    generation(): number {
      current();
      return authorityGeneration;
    },
    subject(): string | null {
      return current()?.subject ?? null;
    },
    hostId(): string | null {
      return current()?.hostId ?? null;
    },
    hasToken(): boolean {
      return current() !== null;
    },
    /**
     * Install from the trusted local-owner channel. Accepts only a JWT-shaped
     * account bearer bound to a subject, and bounds how long a stale token is
     * honored. `hostId` is optional: when present it must be the account host
     * UUID and is preferred over the daemon's configured host id. Returns false
     * for anything else; the caller must not retry with a relaxed shape.
     */
    install(raw: unknown, ttlMs?: number): boolean {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
      const candidate = raw as { token?: unknown; subject?: unknown; hostId?: unknown };
      const token = candidate.token;
      const subject = candidate.subject;
      const hostId = candidate.hostId;
      if (
        typeof token !== "string" ||
        token.length < MIN_TOKEN_LENGTH ||
        token.length > MAX_TOKEN_LENGTH ||
        !ACCESS_TOKEN.test(token)
      )
        return false;
      if (typeof subject !== "string" || !SUBJECT.test(subject)) return false;
      if (hostId !== undefined && (typeof hostId !== "string" || !HOST_ID.test(hostId)))
        return false;
      const ttl =
        typeof ttlMs === "number" && Number.isSafeInteger(ttlMs) && ttlMs > 0
          ? Math.min(ttlMs, maxAgeMs)
          : maxAgeMs;
      current();
      if (!identity || identity.subject !== subject || identity.hostId !== (hostId ?? null))
        authorityGeneration += 1;
      identity = { subject, hostId: typeof hostId === "string" ? hostId : null };
      active = {
        token,
        subject,
        hostId: typeof hostId === "string" ? hostId : null,
        expiresAt: now() + ttl,
      };
      return true;
    },
    clear(): void {
      authorityGeneration += 1;
      active = null;
      identity = null;
    },
  };
}

export type HostAccountAuthorization = ReturnType<typeof createHostAccountAuthorization>;
