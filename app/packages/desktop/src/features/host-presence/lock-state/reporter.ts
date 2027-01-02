export const HOST_LOCK_STATE_EVENT = "host-lock-state";
export const HOST_LOCK_STATE_COMMAND = "desktop_get_host_lock_state";

export interface HostLockStatePayload {
  locked: boolean;
  observedAt: number;
}

interface PowerMonitorLockEvents {
  on(event: "lock-screen" | "unlock-screen", listener: () => void): unknown;
  off(event: "lock-screen" | "unlock-screen", listener: () => void): unknown;
  getSystemIdleState?(idleThreshold: number): string;
}

export interface HostLockStateReporterDeps {
  powerMonitor: PowerMonitorLockEvents;
  emit: (state: HostLockStatePayload) => void;
  now: () => number;
  /** How often a lock found at start is re-read until it clears. */
  recheckMs?: number;
}

export interface HostLockStateReporter {
  getState(): HostLockStatePayload;
  start(): void;
  dispose(): void;
}

/**
 * Tracks the host's OS lock state from `powerMonitor` and reports every
 * transition through the injected `emit`. The renderer reads the current value
 * separately, so the reporter always keeps a fresh snapshot. A screen already
 * locked at start sends no event, so it is read once from the idle state and
 * re-read until it clears: Windows also reports "locked" for a running screen
 * saver, which ends without an unlock event.
 */
export function createHostLockStateReporter(
  deps: HostLockStateReporterDeps,
): HostLockStateReporter {
  let state: HostLockStatePayload = { locked: false, observedAt: deps.now() };
  let started = false;

  let recheck: ReturnType<typeof setInterval> | undefined;
  const stopRecheck = () => {
    clearInterval(recheck);
    recheck = undefined;
  };
  const idleLocked = () => deps.powerMonitor.getSystemIdleState?.(1) === "locked";

  const observe = (locked: boolean) => {
    stopRecheck();
    state = { locked, observedAt: deps.now() };
    deps.emit(state);
  };
  const handleLocked = () => observe(true);
  const handleUnlocked = () => observe(false);

  return {
    getState: () => state,
    start() {
      if (started) return;
      started = true;
      deps.powerMonitor.on("lock-screen", handleLocked);
      deps.powerMonitor.on("unlock-screen", handleUnlocked);
      if (!idleLocked()) return;
      observe(true);
      recheck = setInterval(() => {
        if (!idleLocked()) observe(false);
      }, deps.recheckMs ?? 5_000);
      recheck.unref?.();
    },
    dispose() {
      if (!started) return;
      started = false;
      stopRecheck();
      deps.powerMonitor.off("lock-screen", handleLocked);
      deps.powerMonitor.off("unlock-screen", handleUnlocked);
    },
  };
}
