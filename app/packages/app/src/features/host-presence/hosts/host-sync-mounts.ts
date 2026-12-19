import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  mountRemoteModelBridge,
  useRemoteModelFailures,
} from "@/features/models/remote-models/runtime";
import { mountHostWakeSync } from "@/features/host-presence/host-wake/runtime/index";
import { mountWorkOnThisComputerBridge } from "@/features/work-on-this-computer/runtime";
import { useSessionStore } from "@/stores/session-store";

export interface HostSyncMountOptions {
  serverId: string;
  client: DaemonClient;
  getClient: (id: string) => DaemonClient | null;
  subscribeRuntime: (listener: () => void) => () => void;
}

/**
 * Mounts the host-scoped Amble bridges (remote models, wake sync)
 * and returns one disposer. Each mount re-reads `server_info.features`, so a host
 * that does not advertise the capability receives no traffic.
 */
export function mountHostSyncModules({
  serverId,
  client,
  getClient,
  subscribeRuntime,
}: HostSyncMountOptions): () => void {
  const features = () => useSessionStore.getState().sessions[serverId]?.serverInfo?.features;
  const unmountRemoteModels = mountRemoteModelBridge({
    serverId,
    client,
    supported: (id) =>
      useSessionStore.getState().sessions[id]?.serverInfo?.features?.remoteModels === true,
    canHostRoutes: (id) => {
      const permissions = useSessionStore.getState().sessions[id]?.serverInfo?.permissions;
      // COMPAT(sessionPermissions): a daemon that omits server_info.permissions keeps the
      // earlier bridge behavior; the host still refuses route registration without daemon.manage.
      return permissions === undefined || permissions.includes("daemon.manage");
    },
    onSourceFailure: (id, code, failure) =>
      useRemoteModelFailures.getState().report(id, code, failure),
    getClient,
    subscribe: (listener) => {
      const runtime = subscribeRuntime(listener);
      const session = useSessionStore.subscribe(listener);
      return () => {
        runtime();
        session();
      };
    },
  });
  const unmountWake = mountHostWakeSync({
    serverId,
    client,
    capability: () => features()?.hostWakeGrant === true,
  });
  const unmountWorkOnThisComputer = mountWorkOnThisComputerBridge({
    serverId,
    client,
    subscribeRuntime,
  });
  return () => {
    unmountRemoteModels();
    unmountWake();
    unmountWorkOnThisComputer();
  };
}
