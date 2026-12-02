/**
 * Shares one in-flight request between concurrent callers of the same read.
 * A caller that arrives while the request is pending receives its promise;
 * once it settles, the next caller starts a fresh request. `reset` drops the
 * pending request so a read issued after a write is never served from a read
 * that began before it.
 */
export interface SingleFlight {
  run<T>(start: () => Promise<T>): Promise<T>;
  reset(): void;
}

export function createSingleFlight(): SingleFlight {
  let pending: Promise<unknown> | null = null;
  return {
    run<T>(start: () => Promise<T>): Promise<T> {
      if (pending) return pending as Promise<T>;
      const request = start();
      const tracked: Promise<unknown> = request.finally(() => {
        if (pending === tracked) pending = null;
      });
      pending = tracked;
      // The caller owns the rejection; this branch only clears the slot.
      tracked.catch(() => undefined);
      return request;
    },
    reset() {
      pending = null;
    },
  };
}
