import { AuthClientError, type SupabaseAuthClient } from "../../../integrations/supabase/index.js";
import { PLAN_LEASE_MAX_MS } from "./lease-bounds.js";

interface Authorization {
  hostId: string;
  accessToken: string;
}
function sameAuthorization(left: Authorization | null, right: Authorization | null): boolean {
  return left?.hostId === right?.hostId && left?.accessToken === right?.accessToken;
}
/**
 * Both tokens belong to one signed-in account on one host. The hourly session refresh replaces
 * the token; that alone must not withdraw a paid lease. A token whose subject cannot be read is
 * treated as another account.
 */
function sameAccount(left: Authorization | null, right: Authorization | null): boolean {
  if (!left || !right || left.hostId !== right.hostId) return false;
  const subject = tokenSubject(left.accessToken);
  return subject !== null && subject === tokenSubject(right.accessToken);
}
function tokenSubject(token: string): string | null {
  try {
    const payload = token.split(".")[1] ?? "";
    const { sub } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: unknown;
    };
    return typeof sub === "string" && sub.length > 0 ? sub : null;
  } catch {
    return null;
  }
}
interface Dependencies {
  client: Pick<SupabaseAuthClient, "claimHost"> | null;
  reconcileAppleSubscription?: SupabaseAuthClient["reconcileAppleSubscription"];
  authorization(): Authorization | null;
  deliver(lease: unknown): Promise<unknown>;
  /** The account service answered Free. An empty delivery alone does not mean that. */
  onFree?(): void;
  now?: () => number;
  random?: () => number;
}
/**
 * Paid tiers the daemon accepts a verified lease for. `premium` is Amble Pro,
 * `ai` is the $100 Amble AI tier and `business` is the reserved row. The daemon
 * resolves per-tier capabilities (including Amble AI) from the tier id, so this
 * boundary forwards every paid tier unchanged instead of dropping `ai`.
 */
type PaidTier = "premium" | "ai" | "business";
const PAID_TIERS: ReadonlySet<PaidTier> = new Set<PaidTier>(["premium", "ai", "business"]);
interface Lease {
  tier: PaidTier;
  expiresAt: string;
  membershipExpiresAt: string;
}
function leaseExpiry(lease: Lease): number {
  return Math.min(Date.parse(lease.expiresAt), Date.parse(lease.membershipExpiresAt));
}
function freeResult(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const value = raw as Record<string, unknown>;
  return value.tier === "free" && hostCapacity(value) !== null;
}
/**
 * The Free reply still carries the server-declared `server_connections` deadline.
 * Renewal follows that deadline at half life (ADR 0142): ten minutes becomes about
 * five, while a previous service's ninety seconds stays about forty-five. A reply
 * without a usable deadline keeps the old fixed cadence, so an older service is
 * never renewed later than before.
 */
function freeExpiry(raw: unknown, now: number): number | null {
  if (!freeResult(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.expiresAt !== "string") return null;
  const expiry = Date.parse(value.expiresAt);
  return expiry > now && expiry <= now + PLAN_LEASE_MAX_MS ? expiry : null;
}
/**
 * The tier's concurrent host capacity. The one-active-server limit is gone: a
 * tier admits up to `plans.hosts` live hosts, so the response must carry a
 * positive capacity instead of the old literal `1`.
 */
function hostCapacity(value: Record<string, unknown>): number | null {
  const limit = value.serverLimit;
  return typeof limit === "number" && Number.isInteger(limit) && limit >= 1 ? limit : null;
}
function paidLease(raw: unknown, now: number): Lease | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const expiry = typeof value.expiresAt === "string" ? Date.parse(value.expiresAt) : 0;
  const membership =
    typeof value.membershipExpiresAt === "string" ? Date.parse(value.membershipExpiresAt) : 0;
  if (
    typeof value.tier !== "string" ||
    !PAID_TIERS.has(value.tier as PaidTier) ||
    hostCapacity(value) === null ||
    !(expiry > now) ||
    expiry > now + PLAN_LEASE_MAX_MS ||
    !(membership > now)
  )
    return null;
  return {
    tier: value.tier as PaidTier,
    expiresAt: value.expiresAt as string,
    membershipExpiresAt: value.membershipExpiresAt as string,
  };
}
function reconciledPaidStatus(raw: unknown, now: number): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const value = raw as Record<string, unknown>;
  return (
    value.scope === "account" &&
    (value.status === "active" || value.status === "ending") &&
    value.verified === true &&
    typeof value.expiresAt === "number" &&
    Number.isSafeInteger(value.expiresAt) &&
    value.expiresAt > now
  );
}
/** Server-verified leases only. No price, tier or entitlement comes from renderer input. */
export function createPreviewEntitlementSync(deps: Dependencies) {
  let generation = 0;
  let abort = new AbortController();
  let closed = false;
  let nextCheckAt = 0;
  let failures = 0;
  let previous: Authorization | null = null;
  let pending: Promise<void> | null = null;
  let retainedLease: Lease | null = null;
  let verifiedMembershipExpiry: number | null = null;
  let recoveryAttempts = 0;
  let nextRecoveryAt = 0;
  function retireRecovery() {
    verifiedMembershipExpiry = null;
    recoveryAttempts = 0;
    nextRecoveryAt = 0;
  }
  const now = deps.now ?? Date.now;
  const jitter = (minimum: number, maximum: number) =>
    minimum + (deps.random ?? Math.random)() * (maximum - minimum);
  let deliveries: Promise<unknown> = Promise.resolve();
  const deliver = (value: unknown) => {
    deliveries = deliveries.catch(() => {}).then(() => deps.deliver(value));
    return deliveries;
  };
  function schedule(
    lease: Lease | null,
    healthy: boolean,
    signedIn: boolean,
    freeExpiresAt: number | null,
  ) {
    const checkedAt = now();
    if (lease) {
      failures = 0;
      const membershipExpiry = Date.parse(lease.membershipExpiresAt);
      if (verifiedMembershipExpiry !== membershipExpiry) {
        retireRecovery();
        verifiedMembershipExpiry = membershipExpiry;
      }
      // Renew before the server lease or membership expires. Never extend it locally.
      nextCheckAt = checkedAt + Math.max(1000, (leaseExpiry(lease) - checkedAt) * jitter(0.5, 0.7));
    } else if (healthy) {
      failures = 0;
      // A healthy Free reply still clears access. After an actually verified term
      // ends, briefly check for its store renewal without retaining the expired lease.
      // Free replies never move this deadline; early revocation retires the context.
      if (verifiedMembershipExpiry !== null && checkedAt < verifiedMembershipExpiry) {
        retireRecovery();
      }
      const recoveryRemaining =
        verifiedMembershipExpiry === null ? 0 : verifiedMembershipExpiry + 120_000 - checkedAt;
      if (signedIn && recoveryRemaining > 0) {
        nextCheckAt = checkedAt + Math.max(1000, Math.min(jitter(1000, 3000), recoveryRemaining));
        return;
      }
      retireRecovery();
      // A signed-in host renews its `server_connections` claim before the
      // server-declared deadline, because that row is the account heartbeat and a
      // lapsed row makes the host read as signed out. A reply without a deadline
      // keeps the previous fixed cadence, which is what an older service issues.
      if (signedIn && freeExpiresAt !== null) {
        nextCheckAt = checkedAt + Math.max(1000, (freeExpiresAt - checkedAt) * jitter(0.5, 0.7));
        return;
      }
      nextCheckAt =
        checkedAt + (signedIn ? jitter(45_000, 70_000) : jitter(5 * 60_000, 10 * 60_000));
    } else {
      failures = Math.min(failures + 1, 5);
      const retry = Math.min(15 * 60_000, 60_000 * 2 ** (failures - 1));
      nextCheckAt = checkedAt + jitter(retry * 0.8, retry);
    }
  }
  /** True when a live account session should hold the `server_connections` heartbeat. */
  const holdsConnection = (auth: Authorization | null) => auth !== null && deps.client !== null;
  async function recover(
    auth: Authorization,
    current: number,
    signal: AbortSignal,
  ): Promise<Lease | null> {
    const epoch = verifiedMembershipExpiry;
    const startedAt = now();
    if (
      !deps.reconcileAppleSubscription ||
      !deps.client?.claimHost ||
      epoch === null ||
      startedAt < epoch ||
      startedAt >= epoch + 120_000 ||
      startedAt < nextRecoveryAt ||
      recoveryAttempts >= 4
    )
      return null;
    // A forced refresh cannot bypass this account/term's attempt budget. A timeout
    // has an unknown server outcome and consumes its slot just like any other result.
    recoveryAttempts++;
    nextRecoveryAt = startedAt + 30_000;
    const deadline = Math.min(startedAt + 15_000, epoch + 120_000);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    let onAbort: () => void = () => {};
    const interrupted = new Promise<never>((_, reject) => {
      onAbort = () => reject(new AuthClientError("ACCOUNT_UNAVAILABLE"));
      controller.signal.addEventListener("abort", onAbort, { once: true });
    });
    const timer = setTimeout(cancel, Math.max(0, Math.min(15_000, deadline - now())));
    const currentAttempt = () =>
      !closed &&
      current === generation &&
      !signal.aborted &&
      !controller.signal.aborted &&
      sameAuthorization(auth, deps.authorization()) &&
      verifiedMembershipExpiry === epoch &&
      now() < deadline;
    try {
      if (signal.aborted) cancel();
      const operation = async () => {
        if (!currentAttempt()) return null;
        const status = await deps.reconcileAppleSubscription!(auth.accessToken, controller.signal);
        if (!currentAttempt() || !reconciledPaidStatus(status, now())) return null;
        // The durable status only permits a new host claim. Only that claim's
        // validated, unexpired lease may reach the daemon; status never grants access.
        const raw = await deps.client!.claimHost!(auth.hostId, auth.accessToken, controller.signal);
        return currentAttempt() ? paidLease(raw, now()) : null;
      };
      return await Promise.race([operation(), interrupted]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      controller.signal.removeEventListener("abort", onAbort);
      controller.abort();
    }
  }
  function retiredRequest(current: number): boolean {
    return closed || current !== generation;
  }
  function canRecoverFree(
    healthy: boolean,
    lease: Lease | null,
    auth: Authorization | null,
  ): auth is Authorization {
    return !!(healthy && !lease && auth && deps.client?.claimHost);
  }
  function settleRequest(
    auth: Authorization | null,
    lease: Lease | null,
    healthy: boolean,
    unavailable: boolean,
    freeExpiresAt: number | null,
  ): Lease | null {
    const latest = deps.authorization();
    if (!sameAuthorization(auth, latest)) {
      lease =
        sameAccount(auth, latest) && retainedLease && leaseExpiry(retainedLease) > now()
          ? retainedLease
          : null;
      nextCheckAt = 0;
      retireRecovery();
    } else {
      schedule(lease, healthy, holdsConnection(auth), freeExpiresAt);
      if (unavailable && retainedLease && leaseExpiry(retainedLease) > now()) lease = retainedLease;
    }
    retainedLease = lease;
    return lease;
  }
  function reportFree(auth: Authorization, raw: unknown) {
    if (freeResult(raw) && sameAuthorization(auth, deps.authorization())) deps.onFree?.();
  }
  async function request(auth: Authorization | null) {
    const current = ++generation;
    abort.abort();
    abort = new AbortController();
    const signal = abort.signal;
    let lease: Lease | null = null;
    let healthy = !auth || !deps.client?.claimHost;
    let unavailable = false;
    let cleared = false;
    let freeExpiresAt: number | null = null;
    try {
      if (auth && deps.client?.claimHost) {
        const raw = await deps.client.claimHost(auth.hostId, auth.accessToken, signal);
        lease = paidLease(raw, now());
        healthy = lease !== null || freeResult(raw);
        reportFree(auth, raw);
        freeExpiresAt = freeExpiry(raw, now());
      }
    } catch (error) {
      // Transport failures may retain the existing lease, never mint a replacement.
      // Auth rejection, invalid responses and unknown failures still clear access.
      unavailable = error instanceof AuthClientError && error.code === "ACCOUNT_UNAVAILABLE";
    }
    if (retiredRequest(current)) return;
    if (sameAuthorization(auth, deps.authorization())) {
      if (!healthy && !unavailable) retireRecovery();
      if (canRecoverFree(healthy, lease, auth)) {
        // Withdraw access before any status work, even if IPC fails. Host-side
        // expiry remains independent. No expired lease is retained while waiting.
        retainedLease = null;
        await deliver(null).catch(() => {});
        cleared = true;
        if (retiredRequest(current)) return;
        if (sameAuthorization(auth, deps.authorization()))
          lease = await recover(auth, current, signal);
      }
    }
    if (retiredRequest(current)) return;
    lease = settleRequest(auth, lease, healthy, unavailable, freeExpiresAt);
    if (lease || !cleared) await deliver(lease).catch(() => {});
  }
  function sync(force = false): Promise<void> {
    if (closed) return Promise.resolve();
    const auth = deps.authorization();
    const same = sameAuthorization(auth, previous);
    if (same && pending) return pending;
    if (same && !force && now() < nextCheckAt) return Promise.resolve();
    if (!same) {
      failures = 0;
      if (!sameAccount(auth, previous)) {
        if (retainedLease) void deliver(null).catch(() => {});
        retainedLease = null;
      }
      retireRecovery();
    }
    previous = auth;
    const operation = request(auth);
    pending = operation;
    void operation
      .finally(() => {
        if (pending === operation) pending = null;
      })
      .catch(() => {});
    return operation;
  }
  return {
    sync,
    nextRefreshDelayMs: () => Math.max(1000, nextCheckAt - now()),
    async close() {
      closed = true;
      generation++;
      abort.abort();
      retainedLease = null;
      retireRecovery();
      await deliver(null).catch(() => {});
    },
  };
}
