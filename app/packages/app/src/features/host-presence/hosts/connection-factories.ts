import { DaemonClient, type DaemonClientConfig } from "@getpaseo/client/internal/daemon-client";
import {
  buildDesktopDaemonTransportUrl,
  createDesktopDaemonTransportFactory,
} from "@/desktop/daemon/desktop-daemon-transport";
import { resolveActiveConnectionScope } from "@/utils/host-connection-presentation";
import type { ConnectionProbeState } from "@/utils/connection-selection";
import { useSessionStore } from "@/stores/session-store";
import { forgetHostPermissions } from "@/runtime/host-permissions-cache";
import type { HostConnection } from "@/types/host-connection";

export function isAvailableLocalProbe(probe: ConnectionProbeState | undefined): boolean {
  return probe?.status === "available" && probe.scope === "local";
}

export function availableConnectionProbe(
  client: DaemonClient,
  latencyMs: number,
): ConnectionProbeState {
  // Saved LAN connections may fall back to relay; saved relays may use learned LAN.
  const route = client.getConnectionRoute?.();
  if (!route) return { status: "available", latencyMs };
  const scope =
    route.type === "relay"
      ? "remote"
      : resolveActiveConnectionScope({
          type: "directTcp",
          endpoint: route.endpoint,
          display: route.endpoint,
        });
  return { status: "available", latencyMs, scope };
}

export function activeConnectionProbe(client: DaemonClient): ConnectionProbeState | null {
  if (client.getConnectionState().status !== "connected") {
    return { status: "unavailable", latencyMs: null };
  }
  const rttMs = client.getLastLivenessRttMs();
  return rttMs === null ? null : availableConnectionProbe(client, rttMs);
}

export function createSshDaemonClient(
  base: Omit<DaemonClientConfig, "url">,
  connection: Extract<HostConnection, { type: "remoteSsh" }>,
  transportFactory: ReturnType<typeof createDesktopDaemonTransportFactory>,
): DaemonClient {
  if (!transportFactory) {
    throw new Error("Remote SSH is only available in the desktop app.");
  }
  return new DaemonClient({
    ...base,
    transportFactory,
    url: buildDesktopDaemonTransportUrl({
      transportType: "ssh",
      host: connection.host,
      ...(connection.sshPort !== undefined ? { sshPort: connection.sshPort } : {}),
      ...(connection.daemonPort !== undefined ? { daemonPort: connection.daemonPort } : {}),
    }),
  });
}

export function createDirectSocketClientConfig(
  base: Omit<DaemonClientConfig, "url">,
  connection: { type: "directSocket" | "directPipe"; path: string },
  desktopTransportFactory: ReturnType<typeof createDesktopDaemonTransportFactory>,
): DaemonClientConfig {
  return {
    ...base,
    ...(desktopTransportFactory ? { transportFactory: desktopTransportFactory } : {}),
    url: buildDesktopDaemonTransportUrl({
      transportType: connection.type === "directSocket" ? "socket" : "pipe",
      transportPath: connection.path,
    }),
  };
}

/**
 * The host ended this device's access. Drop the persisted last-granted level and
 * the live session's stale permissions so presentation gates fall back to
 * unknown (recovery stays available, administration hidden) instead of showing
 * the revoked grant. Sleep or network loss never reaches this path.
 */
export function revokeHostAccessGrant(serverId: string): void {
  forgetHostPermissions(serverId);
  useSessionStore.getState().clearSessionPermissions(serverId);
}
