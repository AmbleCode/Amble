import { BrowserWindow, powerMonitor } from "electron";
import {
  HOST_LOCK_STATE_COMMAND,
  HOST_LOCK_STATE_EVENT,
  createHostLockStateReporter,
  type HostLockStatePayload,
} from "./reporter.js";

export { HOST_LOCK_STATE_COMMAND, HOST_LOCK_STATE_EVENT };
export type { HostLockStatePayload };

function broadcastHostLockState(state: HostLockStatePayload): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(`paseo:event:${HOST_LOCK_STATE_EVENT}`, state);
    }
  }
}

const hostLockStateReporter = createHostLockStateReporter({
  powerMonitor,
  emit: broadcastHostLockState,
  now: () => Date.now(),
});

export function getHostLockState(): HostLockStatePayload {
  return hostLockStateReporter.getState();
}

export function startHostLockStateReporting(): void {
  hostLockStateReporter.start();
}

export function stopHostLockStateReporting(): void {
  hostLockStateReporter.dispose();
}
