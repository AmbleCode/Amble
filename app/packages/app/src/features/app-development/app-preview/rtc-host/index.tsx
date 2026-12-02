import { useEffect, useRef } from "react";
import { getDesktopHost } from "@/desktop/host";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import {
  startPreviewRtcHostBridge,
  type DesktopPreviewRtcBridge,
  type PreviewRtcDaemonClient,
} from "../rtc-host-bridge";
import { createPreviewRtcReporterLifecycle } from "./reporter-lifecycle";

export { startPreviewRtcHostBridge } from "../rtc-host-bridge";
export type {
  DesktopPreviewRtcBridge,
  PreviewRtcDaemonClient,
  StartPreviewRtcHostBridgeInput,
} from "../rtc-host-bridge";

/** Registers the no-capture RTC engine for this Electron-managed daemon only. */
export function PreviewRtcHostReporter() {
  const serverId = useLocalDaemonServerId();
  const client = useHostRuntimeClient(serverId ?? "");
  const connected = useHostRuntimeIsConnected(serverId ?? "");
  const connectionEpoch = useHostRuntimeSnapshot(serverId ?? "")?.connectionEpoch;
  const lifecycle = useRef(createPreviewRtcReporterLifecycle());

  useEffect(() => {
    if (!serverId || !client || !connected) return;
    const desktop = getDesktopHost() as
      | (ReturnType<typeof getDesktopHost> & { previewRtc?: DesktopPreviewRtcBridge })
      | null;
    const host = desktop?.previewRtc;
    if (
      !host ||
      typeof (client as unknown as PreviewRtcDaemonClient).sendPreviewRtcEngineMessage !==
        "function"
    )
      return;
    return lifecycle.current.start(
      (onStopped) =>
        startPreviewRtcHostBridge({
          serverId,
          client: client as unknown as PreviewRtcDaemonClient,
          host,
          onStopped,
        }),
      (error) => console.warn("[PreviewRtc] Host registration failed", error),
    );
  }, [client, connected, connectionEpoch, serverId]);
  return null;
}
