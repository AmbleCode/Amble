import { useCallback, useSyncExternalStore } from "react";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import type { ConnectedBuildPeer } from "@getpaseo/protocol/connected-build";
import {
  createConnectedBuildModel,
  type ConnectedBuildComputer,
  type ConnectedBuildDestination,
  type ConnectedBuildConnection,
  type ConnectedBuildUnavailableComputer,
  type ConnectedBuildUnavailableReason,
} from "./model";

type RuntimeStore = ReturnType<typeof getHostRuntimeStore>;

function connectionIssue(
  runtime: RuntimeStore,
  serverId: string,
): ConnectedBuildUnavailableReason | null {
  const client = runtime.getClient(serverId);
  const snapshot = runtime.getSnapshot(serverId);
  const info = client?.getLastServerInfoMessage();
  if (!client || !snapshot || client.getConnectionState().status !== "connected" || !info)
    return "offline";
  if (info.serverId !== serverId || info.features?.connectedBuild !== true) return "needs-update";
  if (
    !info.permissions?.includes("workspace.read") ||
    !info.permissions.includes("workspace.write")
  )
    return "needs-access";
  return null;
}

function hostPlatform(runtime: RuntimeStore, serverId: string) {
  return runtime.getClient(serverId)?.getLastServerInfoMessage()?.platform ?? null;
}

/** Other computers that could build this project, and the Macs that cannot yet, with why. */
export function describeConnectedBuildComputers(
  runtime: RuntimeStore,
  sourceServerId: string,
  options?: { anyComputer?: boolean },
) {
  const computers: ConnectedBuildComputer[] = [];
  const unavailable: ConnectedBuildUnavailableComputer[] = [];
  for (const host of runtime.getHosts()) {
    if (host.serverId === sourceServerId) continue;
    const platform = hostPlatform(runtime, host.serverId);
    // A paired Windows or Linux computer is not a Mac candidate; only unreachable hosts whose
    // platform was never reported might be one, so those stay in the list.
    if (!options?.anyComputer && platform !== null && platform !== "macos") continue;
    const reason = connectionIssue(runtime, host.serverId);
    if (reason === null && (options?.anyComputer || platform === "macos"))
      computers.push({ serverId: host.serverId, label: host.label });
    else
      unavailable.push({
        serverId: host.serverId,
        label: host.label,
        reason: reason ?? "needs-update",
      });
  }
  return { computers, unavailable, sourceIsMac: hostPlatform(runtime, sourceServerId) === "macos" };
}

export function createRuntimeConnectedBuildModel(
  source: ConnectedBuildPeer,
  options?: { anyComputer?: boolean },
) {
  const runtime = getHostRuntimeStore();
  function connection(serverId: string): ConnectedBuildConnection | null {
    if (connectionIssue(runtime, serverId) !== null) return null;
    const client = runtime.getClient(serverId);
    const snapshot = runtime.getSnapshot(serverId);
    const info = client?.getLastServerInfoMessage();
    if (!client || !snapshot) return null;
    return {
      identity: JSON.stringify([serverId, snapshot.clientGeneration, snapshot.activeConnectionId]),
      request: (input) => client.connectedBuild.request(input),
      liveSupported: info?.features?.connectedBuildLiveSync === true,
      watch: (input, listener) => client.connectedBuild.watch(input, listener),
    };
  }
  const scope = { anyComputer: options?.anyComputer === true };
  return createConnectedBuildModel({
    source,
    connection,
    computers: () => describeConnectedBuildComputers(runtime, source.serverId, scope).computers,
    unavailableComputers: () =>
      describeConnectedBuildComputers(runtime, source.serverId, scope).unavailable,
    sourceIsMac: () => describeConnectedBuildComputers(runtime, source.serverId, scope).sourceIsMac,
    async destinations(serverId) {
      const initial = connection(serverId);
      const client = runtime.getClient(serverId);
      const platform = client?.getLastServerInfoMessage()?.platform;
      if (!initial || !client || (!scope.anyComputer && platform !== "macos"))
        throw new Error("CONNECTED_BUILD_UNAVAILABLE");
      const result: ConnectedBuildDestination[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 5; page++) {
        const response = await client.fetchWorkspaces({
          page: { limit: 200, ...(cursor ? { cursor } : {}) },
        });
        if (
          connection(serverId)?.identity !== initial.identity ||
          runtime.getClient(serverId) !== client
        )
          throw new Error("CONNECTED_BUILD_TARGET_CHANGED");
        for (const workspace of response.entries) {
          if (workspace.archivingAt || !workspace.projectId) continue;
          result.push({
            serverId,
            workspaceId: workspace.id,
            projectId: workspace.projectId,
            label: `${workspace.projectDisplayName} / ${workspace.title ?? workspace.name}`,
            cwd: workspace.workspaceDirectory ?? workspace.projectRootPath,
          });
        }
        if (!response.pageInfo.hasMore) return result;
        if (!response.pageInfo.nextCursor) throw new Error("CONNECTED_BUILD_INVALID");
        cursor = response.pageInfo.nextCursor;
      }
      throw new Error("CONNECTED_BUILD_LIMIT");
    },
  });
}

/**
 * Whether "Build on a Mac" can offer anything beyond the host already running the project.
 * A project hosted on a Mac builds natively there, so the offer only matters when that
 * host is not a Mac or another Mac is paired.
 */
export function useConnectedMacOffer(serverId: string): {
  sourceIsMac: boolean;
  otherMacs: number;
} {
  const hosts = useHosts();
  const subscribe = useCallback(
    (onChange: () => void) => {
      const runtime = getHostRuntimeStore();
      const stops = [serverId, ...hosts.map((host) => host.serverId)].map((id) =>
        runtime.subscribe(id, onChange),
      );
      return () => {
        for (const stop of stops) stop();
      };
    },
    [hosts, serverId],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => offerKey(serverId),
    () => "0:0",
  );
  const [source, others] = snapshot.split(":");
  return { sourceIsMac: source === "1", otherMacs: Number(others) };
}

function offerKey(serverId: string): string {
  const runtime = getHostRuntimeStore();
  const { sourceIsMac, computers, unavailable } = describeConnectedBuildComputers(
    runtime,
    serverId,
  );
  return `${sourceIsMac ? 1 : 0}:${computers.length + unavailable.length}`;
}
