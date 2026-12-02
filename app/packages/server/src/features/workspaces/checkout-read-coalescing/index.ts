/**
 * Single-flight reads for one checkout, with a short reuse window.
 *
 * A polling client asked the daemon for checkout status across many workspaces and produced
 * 300–500 git commands per 30 s on one host (docs/implementation/daemon-event-loop-stalls-20261125.md).
 * Each read spawns `git rev-parse`, `git config`, `git show-ref` and friends, so concurrent and
 * near-simultaneous reads for the same checkout should share one.
 *
 * Contract:
 *
 * - Concurrent reads for one key share one `load`. At most one load per key runs at a time.
 * - A read that finishes within `reuseMs` is served from the cache, so a poll that arrives just
 *   after the previous one does not start a second git walk.
 * - `invalidate` drops the cached value and retires the in-flight read. Readers that arrive after
 *   it share exactly one follow-up read, chained after the in-flight one, so concurrency stays
 *   one and a change during a read cannot be answered by that read's result.
 * - Errors reach every waiter, and the next read retries. A failed read is never cached.
 * - An aborted waiter rejects for that caller only; the shared read keeps running for the rest.
 * - Authorization is not this module's business: it shares a git read, never a caller's answer,
 *   so each caller is still authorized and correlated by its own request.
 */

export interface CheckoutReadOptions {
  /** Cancels this caller's wait, not the shared read. */
  signal?: AbortSignal;
  /** Skip the reuse window. A pending read for the same generation is still shared. */
  force?: boolean;
}

export interface CheckoutReadRequest extends CheckoutReadOptions {
  /** How long a completed read may answer another caller. Defaults to the coalescer's window. */
  reuseMs?: number;
}

export interface CheckoutReadCoalescer {
  read<T>(key: string, load: () => Promise<T>, options?: CheckoutReadRequest): Promise<T>;
  /** The next read for `key` starts fresh; a running read no longer answers new callers. */
  invalidate(key: string): void;
  invalidateWhere(matches: (key: string) => boolean): void;
  clear(): void;
  /** Keys with a read in flight. */
  pendingCount(): number;
}

interface Entry {
  generation: number;
  pending?: { generation: number; promise: Promise<unknown> };
  tail: Promise<void>;
  /** Reads running or queued behind one; keeps the first read synchronous and the rest serial. */
  running: number;
  cached?: { generation: number; startedAt: number; value: unknown };
}

export interface CheckoutReadCoalescerOptions {
  /** Default reuse window for a completed read. */
  reuseMs?: number;
  now?: () => number;
}

export const DEFAULT_CHECKOUT_READ_REUSE_MS = 1_000;

function abortError(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  if (reason instanceof Error) return reason;
  const error = new Error("The checkout read was aborted");
  error.name = "AbortError";
  return error;
}

/** Rejects this waiter on abort; the shared read keeps running for the others. */
function guard<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError(signal));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(abortError(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
        return undefined;
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
        return undefined;
      },
    );
  });
}

export function createCheckoutReadCoalescer(
  options: CheckoutReadCoalescerOptions = {},
): CheckoutReadCoalescer {
  const reuseMs = options.reuseMs ?? DEFAULT_CHECKOUT_READ_REUSE_MS;
  const now = options.now ?? Date.now;
  const entries = new Map<string, Entry>();

  const entryFor = (key: string): Entry => {
    let entry = entries.get(key);
    if (!entry) {
      entry = { generation: 0, tail: Promise.resolve(), running: 0 };
      entries.set(key, entry);
    }
    return entry;
  };

  const read = <T>(key: string, load: () => Promise<T>, request: CheckoutReadRequest = {}) => {
    const { signal, force, reuseMs: requestReuseMs } = request;
    if (signal?.aborted) return Promise.reject(abortError(signal));
    const entry = entryFor(key);
    const window = requestReuseMs ?? reuseMs;
    const cached = entry.cached;
    if (
      !force &&
      cached &&
      cached.generation === entry.generation &&
      now() - cached.startedAt <= window
    ) {
      return guard(Promise.resolve(cached.value as T), signal);
    }
    if (entry.pending && entry.pending.generation === entry.generation) {
      return guard(entry.pending.promise as Promise<T>, signal);
    }

    const generation = entry.generation;
    const startedAt = now();
    entry.running += 1;
    // The first read starts now; a read that follows a change waits for the running one, so one
    // checkout never runs two git walks at once.
    const promise = entry.running === 1 ? load() : entry.tail.then(() => load());
    entry.pending = { generation, promise };
    entry.tail = promise.then(
      () => undefined,
      () => undefined,
    );
    const settle = () => {
      entry.running = Math.max(0, entry.running - 1);
      if (entry.pending?.promise === promise) entry.pending = undefined;
    };
    promise.then(
      (value) => {
        // A change that arrived while this read ran makes its answer stale.
        if (entry.generation === generation) entry.cached = { generation, startedAt, value };
        settle();
        return undefined;
      },
      () => {
        settle();
        return undefined;
      },
    );
    return guard(promise, signal);
  };

  return {
    read,
    invalidate(key) {
      const entry = entries.get(key);
      if (!entry) return;
      entry.generation += 1;
      entry.cached = undefined;
    },
    invalidateWhere(matches) {
      for (const key of entries.keys()) {
        if (matches(key)) {
          const entry = entries.get(key)!;
          entry.generation += 1;
          entry.cached = undefined;
        }
      }
    },
    clear() {
      for (const entry of entries.values()) {
        entry.generation += 1;
        entry.cached = undefined;
      }
    },
    pendingCount() {
      let count = 0;
      for (const entry of entries.values()) if (entry.pending) count += 1;
      return count;
    },
  };
}
