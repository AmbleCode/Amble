import { execFile } from "node:child_process";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { BoundedLockObservation } from "./observation.js";
import { LockedHostService } from "./service.js";

const SERVICE_POLL_MS = 10_000;

const queryService = () =>
  new Promise<string>((resolve) => {
    execFile(
      "sc.exe",
      ["query", "AmbleElevatedInput"],
      { windowsHide: true, timeout: 5000 },
      (error, stdout) => resolve(error ? "" : stdout),
    );
  });

/**
 * Windows shows and controls its lock screen only through the elevated service, so the
 * switch exists only while that service runs. This decides what is offered; the viewing
 * device's handshake with the service is what grants anything.
 */
export async function windowsLockScreenServiceRunning(
  platform: NodeJS.Platform = process.platform,
  query: () => Promise<string> = queryService,
): Promise<boolean> {
  if (platform !== "win32") return false;
  try {
    return /:\s*4\s+RUNNING/.test(await query());
  } catch {
    return false;
  }
}

/**
 * Host-owned locked-host remote-session opt-in. Observation is reported by the host desktop
 * (powerMonitor) over a local-owner session; the daemon does not read the OS lock itself.
 * Default OFF; stale observations read as not locked.
 */
export async function createBootstrapLockedHost(
  daemonConfigStore: DaemonConfigStore,
): Promise<LockedHostService> {
  const windows = process.platform === "win32";
  let running = await windowsLockScreenServiceRunning();
  if (windows) {
    // Setup and removal happen while the daemon runs.
    setInterval(() => {
      void windowsLockScreenServiceRunning().then((now) => (running = now));
    }, SERVICE_POLL_MS).unref();
  }
  return new LockedHostService({
    readEnabled: () => daemonConfigStore.getLockedHost(),
    ...(process.platform === "darwin" || windows
      ? { readDesktopEnabled: () => daemonConfigStore.getLockedDesktop() }
      : {}),
    ...(windows ? { desktopSupported: () => running } : {}),
    observation: new BoundedLockObservation(() => Date.now(), 5 * 60_000),
  });
}
