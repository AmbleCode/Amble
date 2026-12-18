import {
  HOST_ACCOUNT_AUTH_REQUIRED,
  HOST_ACCOUNT_REQUEST_INVALID,
  type HostAccountPlan,
  type HostAccountTokens,
} from "../../../integrations/supabase/host-account.js";

export interface HostAccountLease {
  tier: string;
  expiresAt: string;
  membershipExpiresAt: string | null;
}

export interface HostAccountClientLike {
  signIn(): Promise<HostAccountTokens>;
  refresh(refreshToken: string): Promise<HostAccountTokens>;
  claim(
    accessToken: string,
    hostId: string,
    action: "claim" | "heartbeat",
  ): Promise<HostAccountPlan>;
}

export interface HostAccountRefresherDependencies {
  client: HostAccountClientLike;
  hostId: string;
  /** Receives the verified lease, or null when the account has no paid host access. */
  apply(lease: HostAccountLease | null): void;
  /** The account service answered that the account is Free. */
  applyFree?(): void;
  /**
   * Receives the current account authorization every time the access token changes,
   * or null when the session ends. A headless host installs this into the
   * managed-AI lease authorization in-process so Amble AI can mint a credential.
   * `hostId` is the account host UUID the lease is bound to. The bearer never
   * crosses the WebSocket protocol.
   */
  authorize?(access: { token: string; subject: string; hostId: string } | null): void;
  /**
   * Called after every completed run and on close, so another in-process installer
   * (managed voice) can re-read `session()` immediately instead of waiting out a retry.
   */
  onSessionChanged?(): void;
  now?: () => number;
  random?: () => number;
  schedule?: (task: () => void, delayMs: number) => () => void;
  logger?: { warn(bindings: Record<string, unknown>, message: string): void };
}

const FREE_POLL_FLOOR_MS = 5 * 60_000;
const FREE_POLL_CEILING_MS = 10 * 60_000;
const FAILURE_BASE_MS = 60_000;
const FAILURE_CEILING_MS = 15 * 60_000;

/**
 * Headless host entitlement loop.
 *
 * Mirrors the desktop main process: sign in, read the server-verified host lease,
 * renew it before expiry and fail closed when the server rejects the account. A
 * transport outage preserves the current lease until it lapses rather than
 * inventing Free access; an auth or malformed response clears paid access at once.
 */
export function createHostAccountRefresher(deps: HostAccountRefresherDependencies) {
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const schedule =
    deps.schedule ??
    ((task: () => void, delayMs: number) => {
      const timer = setTimeout(task, delayMs);
      timer.unref?.();
      return () => clearTimeout(timer);
    });

  let tokens: HostAccountTokens | null = null;
  let cancel: (() => void) | null = null;
  let closed = false;
  let failures = 0;
  let generation = 0;
  // The first request after a fresh sign-in claims; later renewals heartbeat.
  let claimed = false;

  const jitter = (minimum: number, maximum: number) => minimum + random() * (maximum - minimum);

  function cancelPending() {
    const pending = cancel;
    cancel = null;
    pending?.();
  }

  function scheduleRun(delayMs: number) {
    if (closed) return;
    cancelPending();
    const current = generation;
    cancel = schedule(
      () => {
        if (closed || current !== generation) return;
        void run();
      },
      Math.max(0, delayMs),
    );
  }

  async function ensureAccess(): Promise<string> {
    if (tokens && tokens.accessExpiresAt > now() + 60_000) return tokens.access;
    if (tokens?.refresh) {
      try {
        tokens = await deps.client.refresh(tokens.refresh);
        deps.authorize?.({
          token: tokens.access,
          subject: tokens.subject,
          hostId: deps.hostId,
        });
        return tokens.access;
      } catch (error) {
        // A rejected refresh token forces a full sign-in; a transport fault must
        // not throw away a still-valid session.
        if (!(error instanceof Error) || error.message !== HOST_ACCOUNT_AUTH_REQUIRED) throw error;
        tokens = null;
      }
    }
    tokens = await deps.client.signIn();
    deps.authorize?.({ token: tokens.access, subject: tokens.subject, hostId: deps.hostId });
    claimed = false;
    return tokens.access;
  }

  function applyPlan(plan: HostAccountPlan) {
    const lease = Date.parse(plan.expiresAt);
    const membership = plan.membershipExpiresAt ? Date.parse(plan.membershipExpiresAt) : 0;
    if (plan.tier === "free" || !(membership > now())) {
      deps.apply(null);
      if (plan.tier === "free") deps.applyFree?.();
      scheduleRun(jitter(FREE_POLL_FLOOR_MS, FREE_POLL_CEILING_MS));
      return;
    }
    deps.apply({
      tier: plan.tier,
      expiresAt: plan.expiresAt,
      membershipExpiresAt: plan.membershipExpiresAt,
    });
    const remaining = Math.min(lease, membership) - now();
    scheduleRun(Math.max(1000, remaining * jitter(0.5, 0.7)));
  }

  function handleFailure(error: unknown) {
    const code = error instanceof Error ? error.message : "";
    // Any failure retires the "already claimed" assumption. A live lease that
    // lapsed, was taken over or rotated makes the server reject a heartbeat with
    // ACCOUNT_SERVER_CONFLICT; retrying the same heartbeat would wedge the host
    // until a restart, so the next run must re-claim. `claim` is an idempotent
    // upsert, so re-running it after a transient outage is safe.
    claimed = false;
    if (code === HOST_ACCOUNT_AUTH_REQUIRED || code === HOST_ACCOUNT_REQUEST_INVALID) {
      tokens = null;
      // A rejected account clears the managed-AI bearer too. A malformed lease
      // response keeps it: the token is still valid and the next run re-signs in.
      if (code === HOST_ACCOUNT_AUTH_REQUIRED) deps.authorize?.(null);
      deps.apply(null);
    }
    failures = Math.min(failures + 1, 5);
    const retry = Math.min(FAILURE_CEILING_MS, FAILURE_BASE_MS * 2 ** (failures - 1));
    deps.logger?.warn(
      { code: code || "HOST_ACCOUNT_UNAVAILABLE" },
      "Headless host entitlement refresh failed",
    );
    scheduleRun(jitter(retry * 0.8, retry));
  }

  async function run() {
    if (closed) return;
    cancel = null;
    const current = generation;
    try {
      const access = await ensureAccess();
      if (closed || current !== generation) return;
      const plan = await deps.client.claim(access, deps.hostId, claimed ? "heartbeat" : "claim");
      if (closed || current !== generation) return;
      claimed = true;
      failures = 0;
      applyPlan(plan);
    } catch (error) {
      if (closed || current !== generation) return;
      handleFailure(error);
    } finally {
      if (!closed && current === generation) deps.onSessionChanged?.();
    }
  }

  return {
    start() {
      scheduleRun(0);
    },
    /**
     * The current account session for another in-process installer (managed voice):
     * the bearer, this host's account UUID and the token deadline, or null when signed
     * out or expired. The bearer is the user's own session and never leaves the daemon.
     */
    session(): { hostId: string; accessToken: string; expiresAt: number } | null {
      if (closed || !tokens || tokens.accessExpiresAt <= now()) return null;
      return { hostId: deps.hostId, accessToken: tokens.access, expiresAt: tokens.accessExpiresAt };
    },
    close() {
      closed = true;
      generation++;
      cancelPending();
      tokens = null;
      deps.authorize?.(null);
      deps.onSessionChanged?.();
    },
  };
}

export type HostAccountRefresher = ReturnType<typeof createHostAccountRefresher>;
