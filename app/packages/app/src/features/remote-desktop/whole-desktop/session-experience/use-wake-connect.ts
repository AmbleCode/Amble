import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { getDesktopHost } from "@/desktop/host";
import { isHostWakeEnabled } from "@/features/host-presence/host-wake/build-policy";
import {
  hostWakeFor,
  prepareHostWake,
} from "@/features/host-presence/host-wake/host-wake-registry";
import { useHostWakeAction } from "@/features/host-presence/host-wake/use-host-wake";
import { canSendWakeFromHere, wakeRouteConfigured } from "./wake-available";
import { runWakeAndConnect, type WakeConnectPhase } from "./wake-connect";

function readConfigured(serverId: string): boolean {
  return wakeRouteConfigured({
    buildEnabled: isHostWakeEnabled(),
    canSendFromHere: canSendWakeFromHere({
      platform: Platform.OS,
      hasDesktopBridge: Boolean(getDesktopHost()?.network?.sendWake),
    }),
    grant: hostWakeFor(serverId).grants.read(),
  });
}

/**
 * Wake this computer from the remote desktop screen, then wait for it to connect. Uses the
 * existing host-wake trigger and the screen's own connection state; it restores a saved wake
 * grant locally (no host request) and sends nothing until the person taps the action.
 */
export function useWakeConnect(serverId: string, connected: boolean) {
  const [configured, setConfigured] = useState(() => readConfigured(serverId));
  const [phase, setPhase] = useState<WakeConnectPhase>({ kind: "idle" });
  const { wake } = useHostWakeAction(serverId, connected);
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    setConfigured(readConfigured(serverId));
    setPhase({ kind: "idle" });
    if (!isHostWakeEnabled()) return;
    let disposed = false;
    void prepareHostWake(serverId)
      .then(() => {
        if (!disposed) setConfigured(readConfigured(serverId));
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      controller.current?.abort();
    };
  }, [serverId]);

  useEffect(() => {
    if (connected)
      setPhase((current) => (current.kind === "idle" ? current : { kind: "connected" }));
  }, [connected]);

  const start = useCallback(() => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    void runWakeAndConnect({
      wake,
      isConnected: () => connectedRef.current,
      onPhase: setPhase,
      signal: next.signal,
    });
  }, [wake]);

  const busy = phase.kind === "waking" || phase.kind === "waiting";
  return { configured, phase, busy, start };
}
