export const HOST_LOCK_STATE_EVENT = "host-lock-state";
export const HOST_LOCK_STATE_COMMAND = "desktop_get_host_lock_state";

export interface HostLockStatePayload {
  locked: boolean;
  observedAt: number;
}

interface PowerMonitorLockEvents {
  on(event: "lock-screen" | "unlock-screen", listener: () => void): unknown;
  off(event: "lock-screen" | "unlock-screen", listener: () => void): unknown;
}

export interface HostLockStateReporterDeps {
  powerMonitor: PowerMonitorLockEvents;
  emit: (state: HostLockStatePayload) => void;
  now: () => number;
}

export interface HostLockStateReporter {
  getState(): HostLockStatePayload;
  start(): void;
  dispose(): void;
}

/**
 * Tracks the host's OS lock state from `powerMonitor` and reports every
 * transition through the injected `emit`. The renderer reads the current value
 * separately, so the reporter always keeps a fresh snapshot. Starting while the
 * screen is already locked is not observable from Electron, so the initial
 * snapshot reads as unlocked until the first transition.
 */
export function createHostLockStateReporter(
  deps: HostLockStateReporterDeps,
): HostLockStateReporter {
  let state: HostLockStatePayload = { locked: false, observedAt: deps.now() };
  let started = false;

  const observe = (locked: boolean) => {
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
    },
    dispose() {
      if (!started) return;
      started = false;
      deps.powerMonitor.off("lock-screen", handleLocked);
      deps.powerMonitor.off("unlock-screen", handleUnlocked);
    },
  };
}
