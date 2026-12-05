import { useEffect, useRef } from "react";
import { getDesktopHost } from "@/desktop/host";
import { useRemoteViewingStatus } from "@/features/remote-desktop/remote-app/viewing-store";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import { startStreamRelayBridge } from "./bridge";
import { createStreamRelayReporterLifecycle } from "./reporter-lifecycle";

export { readStreamApps, startStreamRelayBridge } from "./bridge";
export type {
  StartStreamRelayBridgeInput,
  StreamRelayBridgeHandle,
  StreamRelayDaemonClient,
} from "./bridge";

/**
 * Registers the desktop host engine with the local daemon. Mounted once at the
 * composition root; only the desktop-managed daemon is eligible, and the
 * Electron main process verifies the announced server id is its own before it
 * constructs a capture engine. Non-Electron runtimes and older desktop builds
 * without the bridge render nothing.
 */
export function StreamRelayReporter() {
  const localServerId = useLocalDaemonServerId();
  const client = useHostRuntimeClient(localServerId ?? "");
  const isConnected = useHostRuntimeIsConnected(localServerId ?? "");
  const connectionEpoch = useHostRuntimeSnapshot(localServerId ?? "")?.connectionEpoch;
  const lifecycle = useRef(createStreamRelayReporterLifecycle());
  const startViewing = useRemoteViewingStatus((state) => state.start);
  const stopViewing = useRemoteViewingStatus((state) => state.stop);

  useEffect(() => {
    if (!localServerId || !client || !isConnected) {
      return;
    }
    const host = getDesktopHost()?.streamRelay;
    if (!host) {
      return;
    }

    const release = lifecycle.current.start(
      () =>
        startStreamRelayBridge({
          serverId: localServerId,
          client,
          host,
          // Surface the capture-active "Remote viewing" note at the host itself.
          onActiveSessionsChanged: (active) => {
            if (active > 0) {
              startViewing({ serverId: localServerId, label: "this computer", role: "host" });
            } else {
              stopViewing(localServerId);
            }
          },
        }),
      (error) => {
        console.warn("[StreamRelay] Failed to register the host engine", error);
      },
    );

    return () => {
      release();
      stopViewing(localServerId);
    };
  }, [client, connectionEpoch, isConnected, localServerId, startViewing, stopViewing]);

  return null;
}
