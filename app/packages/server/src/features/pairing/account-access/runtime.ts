import { createHash, randomBytes } from "node:crypto";
import {
  AccountHostBindingBindRequestSchema,
  AccountHostBindingClearRequestSchema,
  AccountHostBindingContextSchema,
  AccountHostChallengeRequestSchema,
  AccountHostProofVerifiedSchema,
  type AccountDeviceRemovalState,
  type AccountHostBindingChallenge,
  type AccountHostBindingContext,
  type AccountHostBindingStatus,
  type AccountHostProofVerified,
} from "@getpaseo/protocol/account-access";
import type { AccountAccessStore } from "./store.js";
import { ACCOUNT_ACCESS_LEASE_MS } from "./lease.js";

interface Dependencies {
  hostId: string;
  daemonPublicKeyB64: string;
  store: Pick<AccountAccessStore, "bindOwner"> | null;
  verifyProof:
    | ((
        context: AccountHostBindingContext,
        proof: string,
        signal: AbortSignal,
      ) => Promise<AccountHostProofVerified>)
    | null;
  /** A diagnostic code for a failed save of the owner binding. */
  report?: (code: "ACCOUNT_STORAGE_UNAVAILABLE") => void;
  now?: () => number;
  monotonicNow?: () => number;
  /**
   * Mutable composition hook fired when the host's owner account actually
   * changes: a verified bind passes the new account id, an explicit local
   * sign-out passes null. It never fires for startup, lease expiry or daemon
   * shutdown, so persisted account-enrolled owners survive a restart. The
   * composition root wires it to retire owners enrolled under another account.
   */
  ownerChange?: { current?: (accountId: string | null) => void };
  /** Whether devices of a signed-out or replaced account still await removal. */
  deviceRemoval?: () => AccountDeviceRemovalState;
}
interface Pending {
  context: AccountHostBindingContext;
  wall: number;
  monotonic: number;
  abort: AbortController;
  consuming: boolean;
}
interface Active {
  challenge: string;
  wall: number;
  monotonic: number;
  proof: AccountHostProofVerified;
  proofHash: string;
  lifetime: AbortController;
}
export interface VerifiedLocalHostBinding {
  readonly context: Readonly<AccountHostBindingContext>;
  readonly bindingProofHash: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly expiresAt: string;
  readonly proofExpiresAt: string;
  readonly signal: AbortSignal;
}
const denied = () => {
  throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
};

/** Local owner binding only. Neither the persisted account ID nor this lease
 * issues remote/device authority; those consumers require their own live proof. */
export function createAccountHostBinding(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  const monotonic = deps.monotonicNow ?? (() => performance.now());
  const identity = AccountHostBindingContextSchema.parse({
    purpose: "local-host-owner-binding",
    hostId: deps.hostId,
    daemonPublicKeyB64: deps.daemonPublicKeyB64,
    challenge: "0".repeat(64),
  });
  let pending: Pending | null = null;
  let active: Active | null = null;
  // Expiry removes account authority, but the exact last binding can still be
  // explicitly signed out to revoke its durable account-enrolled devices.
  let ownerChallenge: string | null = null;
  let failed = false;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const remaining = (value: { wall: number; monotonic: number }) =>
    Math.min(value.wall - now(), value.monotonic - monotonic());
  function cancelPending() {
    const previous = pending;
    pending = null;
    previous?.abort.abort();
  }
  function retireActive() {
    const previous = active;
    active = null;
    previous?.lifetime.abort();
  }
  function persist(accountId: string | null) {
    try {
      deps.store?.bindOwner(accountId);
    } catch {
      deps.report?.("ACCOUNT_STORAGE_UNAVAILABLE");
      failed = true;
      retireActive();
      cancelPending();
      throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    }
  }
  function changeOwner(accountId: string | null) {
    try {
      deps.ownerChange?.current?.(accountId);
    } catch (error) {
      throw new Error("ACCOUNT_DEVICE_REMOVAL_INCOMPLETE", { cause: error });
    }
  }
  // A stored association cannot reactivate after restart without a fresh proof.
  try {
    persist(null);
  } catch {
    /* Optional accounts must not break local startup. */
  }
  function expire() {
    if (pending && remaining(pending) <= 0) cancelPending();
    if (active && remaining(active) <= 0) {
      retireActive();
      try {
        persist(null);
      } catch {
        /* status exposes unavailable; memory authority is gone. */
      }
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = undefined;
    if (closed || failed) return;
    const delay = Math.min(
      pending ? remaining(pending) : Infinity,
      active ? remaining(active) : Infinity,
    );
    if (!Number.isFinite(delay)) return;
    timer = setTimeout(
      () => {
        expire();
        schedule();
      },
      Math.max(1, Math.ceil(delay)),
    );
    timer.unref?.();
  }
  function available() {
    expire();
    if (closed || failed) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    if (!deps.store || !deps.verifyProof) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
  }
  function status(): AccountHostBindingStatus {
    expire();
    if (closed || failed) return { phase: "unavailable", hostId: deps.hostId };
    if (!deps.store || !deps.verifyProof) return { phase: "unconfigured", hostId: deps.hostId };
    return active
      ? { phase: "bound", hostId: deps.hostId, expiresAt: new Date(active.wall).toISOString() }
      : { phase: "unbound", hostId: deps.hostId };
  }
  function challenge(): AccountHostBindingChallenge {
    available();
    cancelPending();
    const context = { ...identity, challenge: randomBytes(32).toString("hex") };
    pending = {
      context,
      wall: now() + ACCOUNT_ACCESS_LEASE_MS,
      monotonic: monotonic() + ACCOUNT_ACCESS_LEASE_MS,
      abort: new AbortController(),
      consuming: false,
    };
    schedule();
    return { context: { ...context }, expiresAt: new Date(pending.wall).toISOString() };
  }
  async function bind(raw: unknown, lifetime?: AbortSignal): Promise<AccountHostBindingStatus> {
    available();
    const parsed = AccountHostBindingBindRequestSchema.safeParse(raw);
    const attempt = pending;
    if (
      !parsed.success ||
      !attempt ||
      attempt.consuming ||
      lifetime?.aborted ||
      Object.keys(attempt.context).some(
        (key) =>
          parsed.data.context[key as keyof AccountHostBindingContext] !==
          attempt.context[key as keyof AccountHostBindingContext],
      )
    )
      return denied();
    attempt.consuming = true;
    const abort = () => {
      if (pending === attempt) cancelPending();
    };
    lifetime?.addEventListener("abort", abort, { once: true });
    let rejectAbort!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const onAbort = () => rejectAbort(new Error("ACCOUNT_ACCESS_PROOF_INVALID"));
    attempt.abort.signal.addEventListener("abort", onAbort, { once: true });
    try {
      const rawProof = await Promise.race([
        deps.verifyProof!(parsed.data.context, parsed.data.proof, attempt.abort.signal),
        stopped,
      ]);
      const proof = AccountHostProofVerifiedSchema.safeParse(rawProof);
      if (
        !proof.success ||
        pending !== attempt ||
        attempt.abort.signal.aborted ||
        lifetime?.aborted ||
        remaining(attempt) <= 0 ||
        Object.keys(attempt.context).some(
          (key) =>
            proof.data[key as keyof AccountHostBindingContext] !==
            attempt.context[key as keyof AccountHostBindingContext],
        )
      )
        return denied();
      const acceptedWall = now();
      const acceptedMonotonic = monotonic();
      const duration = Math.min(
        ACCOUNT_ACCESS_LEASE_MS,
        attempt.wall - acceptedWall,
        attempt.monotonic - acceptedMonotonic,
        Date.parse(proof.data.expiresAt) - acceptedWall,
      );
      if (!(duration > 0)) return denied();
      changeOwner(proof.data.userId);
      persist(proof.data.userId);
      ownerChallenge = attempt.context.challenge;
      retireActive();
      active = {
        challenge: attempt.context.challenge,
        // Persistence takes time. Keep the original deadlines so Main accepts
        // the lease and a slow save cannot extend verified ownership.
        wall: acceptedWall + duration,
        monotonic: acceptedMonotonic + duration,
        proof: proof.data,
        proofHash: createHash("sha256").update(parsed.data.proof).digest("hex"),
        lifetime: new AbortController(),
      };
      return status();
    } finally {
      lifetime?.removeEventListener("abort", abort);
      attempt.abort.signal.removeEventListener("abort", onAbort);
      attempt.abort.abort();
      if (pending === attempt) pending = null;
      schedule();
    }
  }
  /** Drops this run's owner binding and removes every account device. */
  function releaseOwner() {
    ownerChallenge = null;
    retireActive();
    try {
      changeOwner(null);
    } catch (error) {
      try {
        persist(null);
      } catch {
        // The unfinished removal is the problem to report.
      }
      throw error;
    }
    persist(null);
  }
  /**
   * An explicit local sign-out or account deletion. Unlike `clear` it names no binding, so it
   * removes account devices even after a restart, before any account has bound again. Send it
   * for nothing else: it would remove a newly signed-in account's devices too.
   */
  function signOut(raw: unknown): AccountHostBindingStatus {
    if (!AccountHostChallengeRequestSchema.safeParse(raw).success)
      throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
    if (closed) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    cancelPending();
    releaseOwner();
    schedule();
    return status();
  }
  function clear(raw: unknown): AccountHostBindingStatus {
    const parsed = AccountHostBindingClearRequestSchema.safeParse(raw);
    if (!parsed.success) throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
    if (pending?.context.challenge === parsed.data.challenge) cancelPending();
    if (ownerChallenge === parsed.data.challenge) releaseOwner();
    schedule();
    return status();
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    cancelPending();
    retireActive();
    try {
      persist(null);
    } catch {
      /* No active authority survives failed optional storage. */
    }
  }
  function currentBinding(): VerifiedLocalHostBinding | null {
    expire();
    if (closed || failed || !active) return null;
    const { proof } = active;
    return Object.freeze({
      context: Object.freeze({
        purpose: proof.purpose,
        hostId: proof.hostId,
        daemonPublicKeyB64: proof.daemonPublicKeyB64,
        challenge: proof.challenge,
      }),
      bindingProofHash: active.proofHash,
      userId: proof.userId,
      sessionId: proof.sessionId,
      expiresAt: new Date(active.wall).toISOString(),
      proofExpiresAt: proof.expiresAt,
      signal: active.lifetime.signal,
    });
  }
  const deviceRemoval = (): AccountDeviceRemovalState => deps.deviceRemoval?.() ?? "none";
  return { challenge, bind, clear, signOut, status, currentBinding, deviceRemoval, close };
}
export type AccountHostBinding = ReturnType<typeof createAccountHostBinding>;
