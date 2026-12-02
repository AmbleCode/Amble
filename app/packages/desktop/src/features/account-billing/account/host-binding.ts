import {
  AccountHostBindingChallengeSchema,
  AccountHostBindingStatusSchema,
  AccountHostProofIssuedSchema,
  type AccountHostBindingContext,
  type AccountHostProofIssued,
} from "@getpaseo/protocol/account-access";
import { ACCOUNT_LEASE_MS } from "./lease-bounds.js";
import { accountRetryDelayMs } from "./retry-delay.js";
import type { PendingSignOut } from "./pending-sign-out.js";

export interface HostBindingAuthorization {
  userId: string;
  generation: number;
  accessToken: string;
  expiresAt: number;
  signal: AbortSignal;
}
interface Dependencies {
  authorization(): HostBindingAuthorization | null;
  issueProof(
    context: AccountHostBindingContext,
    accessToken: string,
    signal: AbortSignal,
  ): Promise<AccountHostProofIssued>;
  localRequest(route: string, body?: unknown, signal?: AbortSignal): Promise<unknown>;
  /** A verified binding was accepted by the local computer. */
  onBound?(): void;
  /** A binding could not be cleared, so its account's devices may not have been removed. */
  onRemovalFailed?(): void;
  /** The computer completed an explicit sign-out, removing its account devices. */
  onSignedOut?(): void;
  /** Keeps an undelivered explicit sign-out across restarts. */
  pendingSignOut?: PendingSignOut;
  now?: () => number;
  random?: () => number;
}
interface Generation {
  identity: Pick<HostBindingAuthorization, "userId" | "generation" | "signal">;
  abort: AbortController;
  nonces: Set<string>;
  active?: string;
  running?: Promise<void>;
  nextAt: number;
  /** Consecutive failures that reached the account service. */
  failures: number;
  detach(): void;
}
function interrupted<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
  let rejectAbort!: (error: Error) => void;
  const stopped = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const abort = () => rejectAbort(new Error("ACCOUNT_ACCESS_UNAVAILABLE"));
  signal.addEventListener("abort", abort, { once: true });
  return Promise.race([
    Promise.resolve().then(() => {
      if (signal.aborted) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      return operation();
    }),
    stopped,
  ]).finally(() => signal.removeEventListener("abort", abort));
}
/** Main owns account tokens; the selected local daemon owns its actual identity.
 * Known nonces are generation-scoped. Clearing A never cancels B's pending proof. */
export function createHostAccountBindingSync(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  // A binding is only reached once a pending sign-out is delivered or cannot be.
  const onBound = () => {
    deps.pendingSignOut?.clear();
    deps.onBound?.();
  };
  let generation: Generation | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let cleanups: Promise<void> = Promise.resolve();
  let closed = false;
  let errorCode: string | null = null;
  /** Sign-outs asked for in this run, so an earlier delivery never ends a later one. */
  let signOuts = 0;
  let delivering: Promise<void> | null = null;
  /** The computer lacks the sign-out request, so it cannot receive one until it is updated. */
  let unsupported = false;
  const send = (route: string, body: unknown, signal: AbortSignal) => {
    const operation = queue
      .catch(() => {})
      .then(() => interrupted(() => deps.localRequest(route, body, signal), signal));
    queue = operation.catch(() => {});
    return operation;
  };
  /** A request that ends a binding outlives its generation, with its own time limit. */
  async function deliverRelease(
    route: string,
    body: unknown,
  ): Promise<"delivered" | "unsupported" | "failed"> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    timer.unref?.();
    try {
      await send(route, body, abort.signal);
      return "delivered";
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      return code === "ACCOUNT_ACCESS_HOST_UNSUPPORTED" ? "unsupported" : "failed";
    } finally {
      clearTimeout(timer);
      abort.abort();
    }
  }
  const clearNonce = async (nonce: string) =>
    (await deliverRelease("/clear", { challenge: nonce })) === "delivered";
  /** Sends the explicit sign-out, queued at once, ahead of any later request. */
  function deliverSignOut(): Promise<void> {
    const asked = signOuts;
    const cleared = cleanups;
    const sent = deliverRelease("/sign-out", {});
    const attempt: Promise<void> = (async () => {
      await cleared;
      const outcome = await sent;
      if (asked !== signOuts) return;
      unsupported = outcome === "unsupported";
      if (outcome === "delivered") {
        deps.pendingSignOut?.clear();
        deps.onSignedOut?.();
        return;
      }
      if (!generation) errorCode = "ACCOUNT_ACCESS_UNAVAILABLE";
      deps.onRemovalFailed?.();
    })().finally(() => {
      if (delivering === attempt) delivering = null;
    });
    delivering = attempt;
    return attempt;
  }
  /** A pending sign-out reaches the computer before any binding; until it does, none is made. */
  async function settleSignOut() {
    await (delivering ?? deliverSignOut());
    if (deps.pendingSignOut?.pending() && !unsupported)
      throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
  }
  function challenge(value: Generation) {
    const request = () => send("/challenge", {}, value.abort.signal);
    return deps.pendingSignOut?.pending() ? settleSignOut().then(request) : request();
  }
  function retrySignOut() {
    if (!closed && !delivering && deps.pendingSignOut?.pending()) void deliverSignOut();
  }
  function retire(previous: Generation | null, clearBinding = true): Promise<void> {
    if (!previous) return cleanups;
    if (generation === previous) generation = null;
    previous.detach();
    previous.abort.abort();
    const nonces = clearBinding ? [...previous.nonces] : [];
    previous.nonces.clear();
    const cleanup = Promise.all(nonces.map(clearNonce)).then((results) => {
      if (!results.every(Boolean)) {
        if (!generation || generation === previous) errorCode = "ACCOUNT_ACCESS_UNAVAILABLE";
        deps.onRemovalFailed?.();
      }
      return undefined;
    });
    cleanups = Promise.all([cleanups, cleanup]).then(() => undefined);
    return cleanups;
  }
  function current(value: Generation) {
    const auth = deps.authorization();
    return (
      !closed &&
      generation === value &&
      !value.abort.signal.aborted &&
      auth &&
      !auth.signal.aborted &&
      auth.expiresAt > now() &&
      auth.userId === value.identity.userId &&
      auth.generation === value.identity.generation
    );
  }
  async function run(value: Generation) {
    let nonce: string | undefined;
    let reachedService = false;
    try {
      const proposed = AccountHostBindingChallengeSchema.parse(await challenge(value));
      nonce = proposed.context.challenge;
      if (!current(value)) {
        if (!closed) await clearNonce(nonce);
        return;
      }
      value.nonces.add(nonce);
      if (Date.parse(proposed.expiresAt) <= now()) throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      const auth = deps.authorization()!;
      reachedService = true;
      const issued = AccountHostProofIssuedSchema.parse(
        await interrupted(
          () => deps.issueProof(proposed.context, auth.accessToken, value.abort.signal),
          value.abort.signal,
        ),
      );
      if (!current(value)) return;
      if (Date.parse(issued.expiresAt) <= now()) throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      const result = AccountHostBindingStatusSchema.parse(
        await send(
          "/bind",
          {
            context: proposed.context,
            proof: issued.proof,
          },
          value.abort.signal,
        ),
      );
      if (!current(value)) return;
      if (
        result.phase !== "bound" ||
        result.hostId !== proposed.context.hostId ||
        Date.parse(result.expiresAt) <= now() ||
        Date.parse(result.expiresAt) >
          Math.min(Date.parse(proposed.expiresAt), Date.parse(issued.expiresAt))
      )
        throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      if (value.active) value.nonces.delete(value.active);
      value.active = nonce;
      value.nextAt =
        now() +
        Math.max(1000, Math.min(ACCOUNT_LEASE_MS, Date.parse(result.expiresAt) - now()) / 2);
      value.failures = 0;
      errorCode = null;
      onBound();
    } catch (error) {
      if (!current(value)) return;
      errorCode =
        error instanceof Error &&
        /^ACCOUNT_(AUTH_REQUIRED|ACCESS_(SETUP_REQUIRED|REQUEST_INVALID|PROOF_INVALID|BUSY|UNAVAILABLE))$/.test(
          error.message,
        )
          ? error.message
          : "ACCOUNT_ACCESS_UNAVAILABLE";
      // A daemon that is not answering yet costs the account nothing and stays prompt.
      if (reachedService) value.failures += 1;
      value.nextAt =
        now() +
        accountRetryDelayMs(
          reachedService ? value.failures : 1,
          errorCode,
          deps.random ?? Math.random,
        );
      if (nonce) {
        value.nonces.delete(nonce);
        await clearNonce(nonce);
      }
    }
  }
  function sync(force = false): Promise<void> {
    if (closed) return Promise.resolve();
    const auth = deps.authorization();
    if (!auth || auth.signal.aborted || auth.expiresAt <= now()) {
      const retired = retire(generation);
      retrySignOut();
      return retired;
    }
    if (
      !generation ||
      generation.identity.userId !== auth.userId ||
      generation.identity.generation !== auth.generation
    ) {
      void retire(generation);
      const value: Generation = {
        identity: { userId: auth.userId, generation: auth.generation, signal: auth.signal },
        abort: new AbortController(),
        nonces: new Set(),
        nextAt: 0,
        failures: 0,
        detach: () => {},
      };
      const abort = () => {
        void retire(value);
      };
      value.identity.signal.addEventListener("abort", abort, { once: true });
      value.detach = () => value.identity.signal.removeEventListener("abort", abort);
      generation = value;
    }
    const value = generation;
    if (value.running) return value.running;
    if (!force && now() < value.nextAt) return Promise.resolve();
    const operation = run(value);
    value.running = operation;
    void operation.finally(() => {
      if (value.running === operation) value.running = undefined;
    });
    return operation;
  }
  /** Call only for a real sign-out or account deletion, before its authorization retires. */
  async function signOut(): Promise<void> {
    if (closed) return;
    signOuts += 1;
    unsupported = false;
    // Saved before sending, so a quit or a lost request leaves it to be sent again.
    deps.pendingSignOut?.set();
    void retire(generation);
    await deliverSignOut();
  }
  /** At startup: warn about a sign-out an earlier run never delivered, and send it again. */
  async function resumeSignOut(): Promise<void> {
    if (closed || !deps.pendingSignOut?.pending()) return;
    deps.onRemovalFailed?.();
    await (delivering ?? deliverSignOut());
  }
  return {
    sync,
    signOut,
    resumeSignOut,
    /** A binding is held until an earlier sign-out reaches the computer. */
    awaitingSignOut: () => !unsupported && deps.pendingSignOut?.pending() === true,
    nextRefreshDelayMs: () =>
      generation && !generation.running ? Math.max(1000, generation.nextAt - now()) : Infinity,
    lastError: () => errorCode,
    async close() {
      closed = true;
      // /clear is an explicit sign-out: the daemon also revokes account pairings.
      // Stop local work on app exit and let the bounded host lease expire instead.
      await retire(generation, false);
    },
  };
}
