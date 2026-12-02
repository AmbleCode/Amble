import { useEffect } from "react";
import { startDesktopCrossHostAgentBridge } from "./agent-bridge";

/**
 * Registers this desktop window as the trusted cross-host responder (see `cross-host-agent-bridge` on the server).
 * Without it the daemon's `cross_host_agent` tool reports CROSS_HOST_RESPONDER_UNAVAILABLE even though the host side is
 * wired. Mounted once in the app shell. It renders nothing, does nothing outside the desktop app (the starter returns a
 * no-op when the desktop preload is missing) and unregisters on unmount.
 */
export function CrossHostAgentBridgeHost(): null {
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | null = null;
    void startDesktopCrossHostAgentBridge()
      .then((dispose) => {
        if (disposed) dispose();
        else stop = dispose;
        return;
      })
      .catch(() => {
        // The daemon may not be up yet; the app retries registration itself while mounted.
      });
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);
  return null;
}
