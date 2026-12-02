import { isRelayWakingReason } from "@getpaseo/client/internal/liveness-policy";
import {
  isLocalNetworkEndpoint,
  resolveHostConnectionScope,
  type HostConnectionScope,
  type HostProfile,
} from "@/types/host-connection";
import type {
  ActiveConnection,
  HostRuntimeConnectionStatus,
  HostRuntimeSnapshot,
} from "@/runtime/host-runtime";

export type { HostConnectionScope };

export type HostConnectionState = "connected" | "connecting" | "offline";

export interface HostConnectionPresentation {
  scope: HostConnectionScope | null;
  state: HostConnectionState;
  /**
   * The relay refused the last upgrade with 502/503/504, so its machine is starting and the
   * client is retrying every 1-3s. Set only together with state "connecting".
   */
  relayStarting?: true;
}

/**
 * Maps an active connection to its local/remote scope. Loopback and
 * private-network direct TCP, local sockets and local pipes are local; relay,
 * off-network direct TCP and remote SSH are remote. This is presentation only;
 * the transport security decision in `host-runtime.ts` / `buildClientConfig`
 * still keys off loopback.
 */
export function resolveActiveConnectionScope(connection: ActiveConnection): HostConnectionScope {
  if (connection.type === "directSocket" || connection.type === "directPipe") {
    return "local";
  }
  if (connection.type === "directTcp") {
    return isLocalNetworkEndpoint(connection.endpoint) ? "local" : "remote";
  }
  return "remote";
}

function resolveHostScope(
  host: HostProfile | null,
  snapshot: HostRuntimeSnapshot | null,
): HostConnectionScope | null {
  if (!host) {
    return null;
  }
  const active = snapshot?.activeConnection ?? null;
  if (active) {
    return resolveActiveConnectionScope(active);
  }
  const preferred = host.preferredConnectionId
    ? (host.connections.find((connection) => connection.id === host.preferredConnectionId) ?? null)
    : null;
  const candidate = preferred ?? host.connections[0] ?? null;
  return candidate ? resolveHostConnectionScope(candidate) : null;
}

export function resolveHostConnectionState(
  status: HostRuntimeConnectionStatus | null | undefined,
): HostConnectionState {
  if (status === "online") return "connected";
  if (status === "connecting" || status === "idle" || status === null || status === undefined) {
    return "connecting";
  }
  return "offline";
}

export function resolveHostConnectionPresentation(input: {
  host: HostProfile | null;
  snapshot: HostRuntimeSnapshot | null;
}): HostConnectionPresentation {
  const scope = resolveHostScope(input.host, input.snapshot);
  if (
    scope === "remote" &&
    input.snapshot?.connectionStatus === "error" &&
    isRelayWakingReason(input.snapshot.lastError)
  ) {
    return { scope, state: "connecting", relayStarting: true };
  }
  return {
    scope,
    state: resolveHostConnectionState(input.snapshot?.connectionStatus),
  };
}

export function resolveHostConnectionScopeLabel(scope: HostConnectionScope | null): string | null {
  if (scope === "local") return "Local";
  if (scope === "remote") return "Remote";
  return null;
}

export function resolveHostConnectionStateLabel(state: HostConnectionState): string {
  if (state === "connected") return "Connected";
  if (state === "connecting") return "Connecting";
  return "Offline";
}

export function resolveHostConnectionPresentationLabel(
  presentation: HostConnectionPresentation,
): string {
  const scope = resolveHostConnectionScopeLabel(presentation.scope);
  const state = presentation.relayStarting
    ? "Starting relay"
    : resolveHostConnectionStateLabel(presentation.state);
  return scope ? `${scope} · ${state}` : state;
}
