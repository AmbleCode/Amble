import { useEffect } from "react";
import {
  listenToDesktopHostLockState,
  readDesktopHostLockState,
} from "@/desktop/electron/host-lock-state";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { startHostLockStateForwarding } from "./forwarder";
export { LockedHostSettingsSection } from "./settings-section";
export type { LockedHostState } from "./settings-section";
export { LOCKED_HOST_FAILURE_CODE } from "./settings-section";

export type { HostLockStateForwarderInput, HostLockStateOwnerClient } from "./forwarder";
export { startHostLockStateForwarding } from "./forwarder";

/**
 * Reports the desktop host's OS lock state to its local owner session. Mounted
 * once at the app composition root; only the local owner connection is eligible,
 * so a paired/remote session never sends `host_lock_state`.
 */
export function HostLockStateReporter() {
  const localServerId = useLocalDaemonServerId();
  const client = useHostRuntimeClient(localServerId ?? "");
  const isConnected = useHostRuntimeIsConnected(localServerId ?? "");

  useEffect(() => {
    if (!localServerId || !client || !isConnected) {
      return;
    }

    let disposed = false;
    let stop: (() => void) | null = null;

    void startHostLockStateForwarding({
      client,
      readCurrent: readDesktopHostLockState,
      listen: listenToDesktopHostLockState,
    })
      .then((off) => {
        if (disposed) {
          off();
          return undefined;
        }
        stop = off;
        return undefined;
      })
      .catch((error) => {
        console.warn("[LockedHost] Failed to forward host lock state", error);
      });

    return () => {
      disposed = true;
      stop?.();
    };
  }, [client, isConnected, localServerId]);

  return null;
}
