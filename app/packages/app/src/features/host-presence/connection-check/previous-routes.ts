import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import type { HostConnection, HostProfile } from "@/types/host-connection";

const connectedRoutesByServer = new Map<string, Set<string>>();

/** Remember a connection ID that has actually reached online or answered a probe. */
export function recordConnectedRoute(serverId: string, connectionId: string | null | undefined) {
  if (!serverId || !connectionId) return;
  let known = connectedRoutesByServer.get(serverId);
  if (!known) {
    known = new Set();
    connectedRoutesByServer.set(serverId, known);
  }
  known.add(connectionId);
}

/** Record any route currently proven online or available in a runtime snapshot. */
export function recordConnectedRoutesFromSnapshot(
  serverId: string,
  snapshot: Pick<
    HostRuntimeSnapshot,
    "connectionStatus" | "activeConnectionId" | "probeByConnectionId"
  > | null,
) {
  if (!snapshot) return;
  if (snapshot.connectionStatus === "online" && snapshot.activeConnectionId) {
    recordConnectedRoute(serverId, snapshot.activeConnectionId);
  }
  if (snapshot.probeByConnectionId) {
    for (const [id, probe] of snapshot.probeByConnectionId.entries()) {
      if (probe.status === "available") recordConnectedRoute(serverId, id);
    }
  }
}

export function getKnownConnectedRouteIds(serverId: string): string[] {
  return [...(connectedRoutesByServer.get(serverId) ?? [])];
}

export function clearKnownConnectedRoutes(serverId?: string) {
  if (serverId) connectedRoutesByServer.delete(serverId);
  else connectedRoutesByServer.clear();
}

/** Collect previously connected, checkable routes for a host. Never includes never-connected or routed paths. */
export function resolvePreviouslyConnectedRoutes(
  host: HostProfile,
  snapshot: Pick<
    HostRuntimeSnapshot,
    "connectionStatus" | "activeConnectionId" | "probeByConnectionId"
  > | null,
): HostConnection[] {
  recordConnectedRoutesFromSnapshot(host.serverId, snapshot);
  const allowed = new Set(getKnownConnectedRouteIds(host.serverId));
  if (host.preferredConnectionId) allowed.add(host.preferredConnectionId);
  return host.connections.filter(
    (connection) => connection.type !== "routed" && allowed.has(connection.id),
  );
}
