import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { BoundedLockObservation } from "./observation.js";
import { LockedHostService } from "./service.js";

/**
 * Host-owned locked-host remote-session opt-in. Observation is reported by the host desktop
 * (powerMonitor) over a local-owner session; the daemon does not read the OS lock itself.
 * Default OFF; stale observations read as not locked.
 */
export function createBootstrapLockedHost(daemonConfigStore: DaemonConfigStore): LockedHostService {
  return new LockedHostService({
    readEnabled: () => daemonConfigStore.getLockedHost(),
    ...(process.platform === "darwin"
      ? { readDesktopEnabled: () => daemonConfigStore.getLockedDesktop() }
      : {}),
    observation: new BoundedLockObservation(() => Date.now(), 5 * 60_000),
  });
}
