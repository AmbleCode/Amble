import { useMemo, useSyncExternalStore } from "react";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { createRemotePairDeviceServices } from "./remote-services";

/** What decides whether another computer's paired devices and network can be managed from here. */
export function useRemotePairedDevices(serverId: string) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const allowed = useSessionStore((state) => {
    const permissions = state.sessions[serverId]?.serverInfo?.permissions;
    return permissions?.includes("access.manage") === true && permissions.includes("daemon.manage");
  });
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.pairedDeviceManagement === true,
  );
  const accountGeneration = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  const services = useMemo(
    () => (client ? createRemotePairDeviceServices(serverId, client) : null),
    [client, serverId],
  );
  return { connected, allowed, supported, services, accountGeneration };
}
