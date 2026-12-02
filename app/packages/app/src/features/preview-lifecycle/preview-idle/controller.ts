export const PREVIEW_IDLE_TIMEOUT_MS = 2 * 60 * 60_000;
export const PREVIEW_RELAY_IDLE_TIMEOUT_MS = 30 * 60_000;

export interface IdlePreviewEntry {
  key: string;
  /** Changes when a tab is reused for another preview; status updates do not change it. */
  identity: string;
  timeoutMs?: number | null;
}

export interface PreviewIdleDependencies {
  now(): number;
  schedule(callback: () => void, delayMs: number): () => void;
  /** False retains a preview with unsaved work and checks again after another idle period. */
  close(key: string): boolean | void;
}

/** One clock per preview, independent of mounting, selection and background refresh. */
export function createPreviewIdleController(deps: PreviewIdleDependencies) {
  interface Clock {
    identity: string;
    deadline: number | null;
    timeoutMs: number | null;
    lastActivityAt: number;
    cancel?: () => void;
  }
  const clocks = new Map<string, Clock>();
  let disposed = false;

  const expire = (key: string, clock: Clock) => {
    if (disposed || clocks.get(key) !== clock) return;
    clock.cancel?.();
    clocks.delete(key);
    if (deps.close(key) === false && !disposed) {
      clocks.set(key, {
        identity: clock.identity,
        timeoutMs: clock.timeoutMs,
        lastActivityAt: deps.now(),
        deadline: clock.timeoutMs === null ? null : deps.now() + clock.timeoutMs,
      });
      arm(key);
    }
  };

  const arm = (key: string) => {
    const clock = clocks.get(key);
    if (!clock || disposed) return;
    clock.cancel?.();
    clock.cancel = undefined;
    if (clock.deadline === null) return;
    clock.cancel = deps.schedule(
      () => {
        if (disposed || clocks.get(key) !== clock) return;
        if (clock.deadline === null) return;
        if (deps.now() < clock.deadline) {
          arm(key);
          return;
        }
        expire(key, clock);
      },
      Math.max(0, clock.deadline - deps.now()),
    );
  };

  return {
    sync(entries: readonly IdlePreviewEntry[]) {
      if (disposed) return;
      const keys = new Set(entries.map((entry) => entry.key));
      for (const [key, clock] of clocks) {
        if (keys.has(key)) continue;
        clock.cancel?.();
        clocks.delete(key);
      }
      for (const entry of entries) {
        const current = clocks.get(entry.key);
        const timeoutMs = entry.timeoutMs === undefined ? PREVIEW_IDLE_TIMEOUT_MS : entry.timeoutMs;
        if (current?.identity === entry.identity) {
          if (current.timeoutMs !== timeoutMs) {
            current.deadline = timeoutMs === null ? null : current.lastActivityAt + timeoutMs;
            current.timeoutMs = timeoutMs;
            arm(entry.key);
          }
          continue;
        }
        current?.cancel?.();
        clocks.set(entry.key, {
          identity: entry.identity,
          timeoutMs,
          lastActivityAt: deps.now(),
          deadline: timeoutMs === null ? null : deps.now() + timeoutMs,
        });
        arm(entry.key);
      }
    },
    activity(key: string) {
      const clock = clocks.get(key);
      if (!clock || disposed) return;
      if (clock.deadline !== null && deps.now() >= clock.deadline) {
        expire(key, clock);
        return;
      }
      clock.lastActivityAt = deps.now();
      clock.deadline = clock.timeoutMs === null ? null : clock.lastActivityAt + clock.timeoutMs;
      // The existing timeout checks the live deadline, avoiding timer churn on pointer movement.
    },
    check() {
      // Closing may synchronously resync the store or reinsert a modified preview.
      const snapshot = Array.from(clocks);
      for (const [key, clock] of snapshot) {
        if (clock.deadline !== null && deps.now() >= clock.deadline) expire(key, clock);
        else arm(key);
      }
    },
    dispose() {
      disposed = true;
      for (const clock of clocks.values()) clock.cancel?.();
      clocks.clear();
    },
  };
}
