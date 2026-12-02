import {
  HostDirectoryLocalContextSchema,
  HostDirectoryChallengeSchema,
  HostDirectoryResponseSchema,
  HostDirectoryLeaseSchema,
  type HostDirectoryLocalContext,
  type HostDirectoryLease,
} from "@getpaseo/protocol/host-directory";
import type { HostDirectoryTransport } from "../../../integrations/supabase/index.js";
import type { HostBindingAuthorization } from "./host-binding.js";
import { accountErrorCode, accountRetryDelayMs } from "./retry-delay.js";
interface Dependencies {
  authorization(): HostBindingAuthorization | null;
  service: Pick<HostDirectoryTransport, "begin" | "commit" | "withdraw">;
  localRequest(route: string, body: unknown, signal: AbortSignal): Promise<unknown>;
  now?: () => number;
  random?: () => number;
}
interface Generation {
  userId: string;
  generation: number;
  signal: AbortSignal;
  abort: AbortController;
  detach(): void;
  running?: Promise<void>;
  binding?: HostDirectoryLocalContext;
  lease?: HostDirectoryLease;
  nextAt: number;
  /** Consecutive failures that reached the account service. */
  failures: number;
}
function interruptible<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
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
/** Metadata publication follows successful local binding. It never enrolls a
 * device, updates pairings or extends the host's independent ownership lease. */
export function createHostDirectorySync(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  let generation: Generation | null = null;
  let closed = false;
  let error: string | null = null;
  const withdrawals = new Set<Promise<void>>();
  function current(value: Generation) {
    const auth = deps.authorization();
    return (
      !closed &&
      generation === value &&
      !value.abort.signal.aborted &&
      auth &&
      !auth.signal.aborted &&
      auth.userId === value.userId &&
      auth.generation === value.generation &&
      auth.expiresAt > now()
    );
  }
  function retire(value: Generation | null) {
    if (!value) return;
    if (generation === value) {
      generation = null;
      error = null;
    }
    value.detach();
    value.abort.abort();
    value.binding = undefined;
    value.lease = undefined;
  }
  function withdrawCurrent(): Promise<void> {
    const value = generation,
      auth = deps.authorization();
    if (
      !value?.lease ||
      !auth ||
      auth.userId !== value.userId ||
      auth.generation !== value.generation ||
      auth.expiresAt <= now() ||
      auth.signal.aborted
    )
      return Promise.resolve();
    const { leaseId } = value.lease;
    value.lease = undefined;
    value.nextAt = 0;
    const abort = new AbortController(),
      timer = setTimeout(() => abort.abort(), 15000);
    timer.unref?.();
    const operation = interruptible(
      () => deps.service.withdraw({ leaseId }, auth.accessToken, abort.signal),
      abort.signal,
    )
      .catch(() => {
        if (!closed && generation === value) error = "ACCOUNT_ACCESS_UNAVAILABLE";
      })
      .finally(() => {
        clearTimeout(timer);
        abort.abort();
        withdrawals.delete(operation);
      });
    withdrawals.add(operation);
    return operation;
  }
  const sameBinding = (a: HostDirectoryLocalContext, b: HostDirectoryLocalContext) =>
    a.bindingProofHash === b.bindingProofHash &&
    JSON.stringify(a.context) === JSON.stringify(b.context) &&
    JSON.stringify(a.offer) === JSON.stringify(b.offer);
  async function run(value: Generation) {
    const abort = new AbortController(),
      cancel = () => abort.abort();
    value.abort.signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, 15000);
    timer.unref?.();
    let reachedService = false;
    const request = (route: string, body: unknown) =>
      interruptible(() => deps.localRequest(route, body, abort.signal), abort.signal);
    const active = () => {
      if (abort.signal.aborted || !current(value)) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    };
    const localContext = async () => {
      const result = HostDirectoryLocalContextSchema.parse(await request("/directory/context", {}));
      active();
      if (Date.parse(result.expiresAt) <= now() || Date.parse(result.proofExpiresAt) <= now())
        throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      return result;
    };
    try {
      active();
      const binding = await localContext();
      if (
        value.binding &&
        value.lease &&
        sameBinding(value.binding, binding) &&
        Date.parse(value.lease.expiresAt) > now()
      ) {
        value.nextAt = Math.min(Date.parse(binding.expiresAt), Date.parse(value.lease.expiresAt));
        return;
      }
      const auth = deps.authorization()!;
      reachedService = true;
      const packet = HostDirectoryChallengeSchema.parse(
        await interruptible(
          () =>
            deps.service.begin(
              {
                context: binding.context,
                bindingProofHash: binding.bindingProofHash,
                offer: binding.offer,
              },
              auth.accessToken,
              abort.signal,
            ),
          abort.signal,
        ),
      );
      active();
      if (
        Date.parse(packet.expiresAt) <= now() ||
        Date.parse(packet.expiresAt) > Date.parse(binding.proofExpiresAt) ||
        !sameBinding(binding, await localContext())
      )
        throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      const response = HostDirectoryResponseSchema.parse(
        await request("/directory/respond", packet),
      );
      active();
      if (
        response.challengeId !== packet.challengeId ||
        !sameBinding(binding, await localContext())
      )
        throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      const fresh = deps.authorization()!;
      const lease = HostDirectoryLeaseSchema.parse(
        await interruptible(
          () => deps.service.commit(response, fresh.accessToken, abort.signal),
          abort.signal,
        ),
      );
      active();
      if (
        lease.leaseId !== packet.challengeId ||
        Date.parse(lease.expiresAt) <= now() ||
        Date.parse(lease.expiresAt) > Date.parse(packet.expiresAt) ||
        !sameBinding(binding, await localContext())
      )
        throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
      value.binding = binding;
      value.lease = lease;
      value.nextAt = Math.min(Date.parse(binding.expiresAt), Date.parse(lease.expiresAt));
      value.failures = 0;
      error = null;
    } catch (cause) {
      if (!current(value)) return;
      error = accountErrorCode(cause);
      value.failures += Number(reachedService);
      value.nextAt =
        now() +
        accountRetryDelayMs(reachedService ? value.failures : 1, error, deps.random ?? Math.random);
    } finally {
      clearTimeout(timer);
      value.abort.signal.removeEventListener("abort", cancel);
      abort.abort();
    }
  }
  function sync(force = false): Promise<void> {
    const auth = deps.authorization();
    if (closed || !auth || auth.signal.aborted || auth.expiresAt <= now()) {
      retire(generation);
      return Promise.resolve();
    }
    if (
      !generation ||
      generation.userId !== auth.userId ||
      generation.generation !== auth.generation
    ) {
      retire(generation);
      const value: Generation = {
        userId: auth.userId,
        generation: auth.generation,
        signal: auth.signal,
        abort: new AbortController(),
        nextAt: 0,
        failures: 0,
        detach: () => {},
      };
      const abort = () => retire(value);
      value.signal.addEventListener("abort", abort, { once: true });
      value.detach = () => value.signal.removeEventListener("abort", abort);
      generation = value;
    }
    const value = generation;
    if (value.running) return value.running;
    // A forced sync republishes a renewed binding. It does not skip a failure backoff.
    if ((!force || value.failures > 0) && now() < value.nextAt) return Promise.resolve();
    const operation = run(value);
    value.running = operation;
    void operation.finally(() => {
      if (value.running === operation) value.running = undefined;
    });
    return operation;
  }
  return {
    sync,
    withdrawCurrent,
    nextRefreshDelayMs: () =>
      generation && !generation.running ? Math.max(1000, generation.nextAt - now()) : Infinity,
    lastError: () => error,
    async close() {
      const withdrawing = withdrawCurrent();
      closed = true;
      retire(generation);
      await Promise.all([withdrawing, ...withdrawals]);
    },
  };
}
