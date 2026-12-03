import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  mountRemoteModelBridge,
  useRemoteModelFailures,
} from "@/features/models/remote-models/runtime";
import { mountHostWakeSync } from "@/features/host-presence/host-wake/runtime/index";
import { mountSharedQueue } from "@/features/queueing/shared-queue/sync";
import { createQueueDeviceLabelSource } from "@/features/queueing/shared-queue/device-label";
import { prepareQueuedAttachmentStage } from "@/composer/attachments/stage";
import { useSessionStore } from "@/stores/session-store";
import { getOrCreateClientId } from "@/utils/client-id";

export interface HostSyncMountOptions {
  serverId: string;
  client: DaemonClient;
  getClient: (id: string) => DaemonClient | null;
  getHosts: () => ReadonlyArray<{ serverId: string }>;
  subscribeRuntime: (listener: () => void) => () => void;
  onQueueSynchronized?: (serverId: string) => void;
}

/**
 * Mounts the host-scoped Amble bridges (remote models, wake sync, shared queue)
 * and returns one disposer. Each mount re-reads `server_info.features`, so a host
 * that does not advertise the capability receives no traffic.
 */
export function mountHostSyncModules({
  serverId,
  client,
  getClient,
  getHosts,
  subscribeRuntime,
  onQueueSynchronized,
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
  const unmountQueue = mountSharedQueue({
    client,
    serverId,
    sourceLabel: createQueueDeviceLabelSource((localServerId) =>
      getHosts().find((candidate) => candidate.serverId === localServerId),
    ),
    sourceId: getOrCreateClientId(),
    onSynchronized: () => onQueueSynchronized?.(serverId),
    prepareStage: (item) =>
      prepareQueuedAttachmentStage({
        attachments: item.attachments as Parameters<
          typeof prepareQueuedAttachmentStage
        >[0]["attachments"],
        supportsForgeAttachments: features()?.forgeSearch === true,
        includeImages: features()?.sharedPendingQueueImages === true,
      }),
  });
  return () => {
    unmountRemoteModels();
    unmountWake();
    unmountQueue();
  };
}
