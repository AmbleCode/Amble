import { randomUUID } from "node:crypto";
import { type ManagedVoiceLease } from "@getpaseo/protocol/managed-voice";
import type { ManagedVoiceRuntime } from "./runtime.js";

export interface HeadlessVoiceAuthorization {
  hostId: string;
  accessToken: string;
  expiresAt: number;
}

export interface HeadlessVoiceService {
  issue(hostId: string, accessToken: string, signal: AbortSignal): Promise<ManagedVoiceLease>;
  revoke(leaseId: string, accessToken: string, signal: AbortSignal): Promise<void>;
}

export interface HeadlessManagedVoiceDependencies {
  /** The daemon's managed-voice runtime; the lease is installed in-process. */
  runtime: Pick<ManagedVoiceRuntime, "install" | "clear">;
  service: HeadlessVoiceService | null;
  /** The signed-in host session, or null when signed out. */
  authorization(): HeadlessVoiceAuthorization | null;
  now?: () => number;
  random?: () => number;
  schedule?: (task: () => void, delayMs: number) => () => void;
  logger?: { warn(bindings: Record<string, unknown>, message: string): void };
}

const UNAUTHENTICATED_RETRY_MS = 20_000;
const UNAUTHENTICATED_RETRY_CEILING_MS = 40_000;
const FAILURE_BASE_MS = 60_000;
const FAILURE_CEILING_MS = 15 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Mints and installs the managed-voice lease for a headless host.
 *
 * The desktop app composes this in Electron main and delivers the lease over
 * local-owner IPC. A container or server has no main, so the same account session the
 * host-account refresher holds is used here in-process. The `amble-voice` service still
 * verifies the account, host and paid term, so a Free account receives the Free
 * allowance and only a paid account receives the unlimited pro lease; nothing is
 * granted from a client field. The lease is short-lived (the service caps it at 90
 * seconds), so it is re-minted on a timer and cleared when the session ends.
 */
export function createHeadlessManagedVoiceSync(deps: HeadlessManagedVoiceDependencies) {
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const schedule =
    deps.schedule ??
    ((task: () => void, delayMs: number) => {
      const timer = setTimeout(task, delayMs);
      timer.unref?.();
      return () => clearTimeout(timer);
    });
  const ownerId = randomUUID();
  let active: { lease: ManagedVoiceLease; accessToken: string } | null = null;
  let cancel: (() => void) | null = null;
  let closed = false;
  let failures = 0;
  let nextAt = 0;
  let pending: Promise<void> | null = null;

  const jitter = (minimum: number, maximum: number) => minimum + random() * (maximum - minimum);

  function cancelPending() {
    const value = cancel;
    cancel = null;
    value?.();
  }

  function scheduleRun(delayMs: number) {
    if (closed) return;
    cancelPending();
    cancel = schedule(
      () => {
        cancel = null;
        void sync(true);
      },
      Math.max(0, delayMs),
    );
  }

  /** Drop the installed lease locally and tell the service to revoke it. */
  async function releaseCurrent(): Promise<void> {
    const value = active;
    if (!value) return;
    active = null;
    deps.runtime.clear(value.lease.leaseId);
    if (!deps.service) return;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    timer.unref?.();
    try {
      await deps.service.revoke(value.lease.leaseId, value.accessToken, abort.signal);
    } catch {
      // The service lease expiry bounds a failed revoke; local access is already gone.
    } finally {
      clearTimeout(timer);
      abort.abort();
    }
  }

  async function mint(auth: HeadlessVoiceAuthorization): Promise<void> {
    if (!deps.service) {
      nextAt = now() + jitter(UNAUTHENTICATED_RETRY_MS, UNAUTHENTICATED_RETRY_CEILING_MS);
      return;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    timer.unref?.();
    try {
      const lease = await deps.service.issue(auth.hostId, auth.accessToken, abort.signal);
      const latest = deps.authorization();
      if (
        closed ||
        abort.signal.aborted ||
        !latest ||
        latest.hostId !== auth.hostId ||
        latest.accessToken !== auth.accessToken
      ) {
        // The account changed while the lease was being minted; do not install it.
        await deps.service
          .revoke(lease.leaseId, auth.accessToken, AbortSignal.timeout(REQUEST_TIMEOUT_MS))
          .catch(() => {});
        return;
      }
      const capability = await deps.runtime.install({ ownerId, lease }, abort.signal);
      if (!capability.usage || capability.usage.tier === "guest")
        throw new Error("VOICE_UNAVAILABLE");
      active = { lease, accessToken: auth.accessToken };
      failures = 0;
      // Re-mint before the short service lease lapses.
      nextAt = now() + Math.max(1000, (Date.parse(lease.expiresAt) - now()) * jitter(0.4, 0.6));
    } catch (error) {
      failures = Math.min(failures + 1, 5);
      const retry = Math.min(FAILURE_CEILING_MS, FAILURE_BASE_MS * 2 ** (failures - 1));
      nextAt = now() + jitter(retry * 0.8, retry);
      deps.logger?.warn(
        {
          code:
            error instanceof Error && /^VOICE_[A-Z_]+$/.test(error.message)
              ? error.message
              : "VOICE_UNAVAILABLE",
        },
        "Headless managed voice lease refresh failed",
      );
    } finally {
      clearTimeout(timer);
      abort.abort();
    }
  }

  async function run(auth: HeadlessVoiceAuthorization | null): Promise<void> {
    if (closed) return;
    if (!auth) {
      await releaseCurrent();
      nextAt = now() + jitter(UNAUTHENTICATED_RETRY_MS, UNAUTHENTICATED_RETRY_CEILING_MS);
    } else {
      if (
        active &&
        (active.accessToken !== auth.accessToken || active.lease.hostId !== auth.hostId)
      ) {
        await releaseCurrent();
      }
      await mint(auth);
    }
    if (!closed) scheduleRun(Math.max(0, nextAt - now()));
  }

  function sync(force = false): Promise<void> {
    if (closed) return Promise.resolve();
    if (pending) return pending;
    const auth = deps.authorization();
    const live = auth && auth.expiresAt > now() ? auth : null;
    const same =
      live !== null &&
      active !== null &&
      active.accessToken === live.accessToken &&
      active.lease.hostId === live.hostId;
    if (!force && same && now() < nextAt) return Promise.resolve();
    const work = run(live).catch(() => {}) as Promise<void>;
    pending = work;
    void work.finally(() => {
      if (pending === work) pending = null;
    });
    return work;
  }

  return {
    sync,
    nextRefreshDelayMs: () => (nextAt ? Math.max(1000, nextAt - now()) : 0),
    start() {
      void sync(true);
    },
    async close() {
      closed = true;
      cancelPending();
      await releaseCurrent();
    },
  };
}
