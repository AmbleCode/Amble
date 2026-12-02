interface Waiter {
  start(): void;
}

/** One source completion at a time; admission and deadlines belong to the endpoint. */
export class RemoteInferenceQueue {
  private active = false;
  private readonly waiting = new Set<Waiter>();

  acquire(signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    if (!this.active) {
      this.active = true;
      return Promise.resolve(this.release());
    }
    return new Promise((resolve, reject) => {
      const abort = () => {
        this.waiting.delete(waiter);
        signal.removeEventListener("abort", abort);
        reject(signal.reason);
      };
      const waiter: Waiter = {
        start: () => {
          signal.removeEventListener("abort", abort);
          resolve(this.release());
        },
      };
      this.waiting.add(waiter);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    });
  }

  private release(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.values().next().value;
      if (next) {
        this.waiting.delete(next);
        next.start();
      } else {
        this.active = false;
      }
    };
  }
}
