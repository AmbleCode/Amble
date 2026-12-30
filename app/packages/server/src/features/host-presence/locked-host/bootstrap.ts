import { access } from "node:fs/promises";
import { win32 } from "node:path";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { BoundedLockObservation } from "./observation.js";
import { LockedHostService } from "./service.js";

/**
 * Windows shows and controls its lock screen only through the separately installed elevated
 * service, so the switch exists only where that program is. No build installs it yet.
 */
export async function windowsLockScreenServiceInstalled(
  platform: NodeJS.Platform = process.platform,
  programFiles: string | undefined = process.env.ProgramFiles,
  exists: (path: string) => Promise<unknown> = access,
): Promise<boolean> {
  if (platform !== "win32" || !programFiles) return false;
  const exe = win32.join(programFiles, "Amble", "ElevatedInput", "amble-elevated-input.exe");
  try {
    await exists(exe);
    return true;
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
  const windowsService = await windowsLockScreenServiceInstalled();
  return new LockedHostService({
    readEnabled: () => daemonConfigStore.getLockedHost(),
    ...(process.platform === "darwin" || windowsService
      ? { readDesktopEnabled: () => daemonConfigStore.getLockedDesktop() }
      : {}),
    observation: new BoundedLockObservation(() => Date.now(), 5 * 60_000),
  });
}
