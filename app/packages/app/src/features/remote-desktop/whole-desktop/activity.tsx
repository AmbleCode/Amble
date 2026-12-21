import { useEffect } from "react";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useRemoteViewingStatus } from "@/features/remote-desktop/remote-app/viewing-store";
import { rememberDesktopStatus } from "./desktop-status-cache";

/** The host keeps the existing persistent remote-viewing callout for desktop sessions too. */
export function DesktopActivityReporter() {
  const serverId = useLocalDaemonServerId() ?? "";
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "streamWholeDesktop");
  useEffect(() => {
    if (!serverId || !client || !connected || !supported) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const key = `whole-desktop-host:${serverId}`;
    const poll = async () => {
      try {
        const status = await client.getDesktopStatus();
        if (disposed) return;
        rememberDesktopStatus(client, status.availability);
        const store = useRemoteViewingStatus.getState();
        if ((status.activeSessions ?? 0) > 0)
          store.start({ serverId: key, label: "this desktop", role: "host" });
        else store.stop(key);
      } catch {
        /* Retain the last indication until the connection owner reports disconnect. */
      }
      if (!disposed)
        timer = setTimeout(() => {
          void poll();
        }, 3000);
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      useRemoteViewingStatus.getState().stop(key);
    };
  }, [client, connected, serverId, supported]);
  return null;
}
