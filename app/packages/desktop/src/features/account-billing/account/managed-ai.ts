import type { HostBindingAuthorization } from "./host-binding.js";

interface Authorization extends HostBindingAuthorization {
  /** The account host UUID the Amble AI lease is bound to (not the daemon server id). */
  hostId: string;
}

interface Dependencies {
  authorization(): Authorization | null;
  localRequest(route: string, body: unknown, signal: AbortSignal): Promise<unknown>;
  now?: () => number;
}

/** The daemon accepts a TTL no longer than this; the session expiry can be shorter. */
const MAX_TTL_MS = 3_600_000;
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Installs the signed-in account bearer into the daemon's local-owner managed-AI
 * authorization, so the daemon can ask the Amble AI lease function for a
 * host-scoped credential. Only Main holds the token; it never reaches the
 * renderer, and the daemon re-verifies the account and host entitlement before it
 * mints anything. The install is refreshed before the account session lapses and
 * cleared on sign-out, so a lapsed account cannot keep requesting credentials.
 */
export function createManagedAiAuthorizationSync(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  let installed: { userId: string; token: string; hostId: string } | null = null;
  let pending: Promise<void> | null = null;
  let nextAt = 0;
  let closed = false;

  async function send(route: string, body: unknown, signal?: AbortSignal): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    timer.unref?.();
    try {
      await deps.localRequest(route, body, signal ?? controller.signal);
    } finally {
      clearTimeout(timer);
      if (!signal) controller.abort();
    }
  }

  async function run(auth: Authorization | null): Promise<void> {
    if (closed) return;
    if (!auth || auth.signal.aborted || auth.expiresAt <= now()) {
      if (installed) {
        installed = null;
        await send("/clear", {}).catch(() => {});
      }
      nextAt = 0;
      return;
    }
    const ttlMs = Math.max(1000, Math.min(MAX_TTL_MS, auth.expiresAt - now()));
    try {
      await send(
        "/install",
        { token: auth.accessToken, subject: auth.userId, hostId: auth.hostId, ttlMs },
        auth.signal,
      );
    } catch {
      nextAt = now() + REQUEST_TIMEOUT_MS;
      return;
    }
    if (closed || auth.signal.aborted) return;
    installed = { userId: auth.userId, token: auth.accessToken, hostId: auth.hostId };
    nextAt = now() + Math.max(1000, ttlMs * 0.5);
  }

  function sync(force = false): Promise<void> {
    if (closed) return Promise.resolve();
    if (pending) return pending;
    const auth = deps.authorization();
    const live = auth && !auth.signal.aborted && auth.expiresAt > now() ? auth : null;
    const same =
      live !== null &&
      installed?.userId === live.userId &&
      installed.token === live.accessToken &&
      installed.hostId === live.hostId;
    if (!force && same && now() < nextAt) return Promise.resolve();
    const work = run(live).catch(() => {}) as Promise<void>;
    pending = work;
    void work.finally(() => {
      if (pending === work) pending = null;
    });
    return work;
  }

  async function retire(): Promise<void> {
    nextAt = 0;
    if (!installed) return;
    installed = null;
    await send("/clear", {}).catch(() => {});
  }

  return {
    sync,
    nextRefreshDelayMs: () => (nextAt ? Math.max(1000, nextAt - now()) : Infinity),
    retire,
    async close() {
      closed = true;
      installed = null;
      await send("/clear", {}).catch(() => {});
    },
  };
}
