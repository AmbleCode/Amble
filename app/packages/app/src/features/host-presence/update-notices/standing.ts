import type { DaemonPermission } from "@getpaseo/protocol/messages";
import { hostSupportsFeature, type HostFeatureName } from "@/runtime/host-features";
import { useSessionStore, type DaemonServerInfo } from "@/stores/session-store";

type ServerInfo = DaemonServerInfo | null | undefined;

/**
 * Whether "update this computer" is true: the computer has answered, it lacks the capability,
 * and it would have told this connection about it. A computer that has not answered yet is
 * connecting or offline, and a permission-gated capability is also absent when access is denied.
 */
export function isHostOutdatedFor(
  serverInfo: ServerInfo,
  feature: HostFeatureName,
  requires?: DaemonPermission,
): boolean {
  if (!serverInfo) return false;
  if (requires && serverInfo.permissions && !serverInfo.permissions.includes(requires))
    return false;
  return !hostSupportsFeature(serverInfo, feature);
}

/** For gates that report offline themselves: false only once the computer lacks the capability. */
export function hostMayHaveFeature(serverInfo: ServerInfo, feature: HostFeatureName): boolean {
  return !serverInfo || hostSupportsFeature(serverInfo, feature);
}

export function useHostOutdatedFor(
  serverId: string | null | undefined,
  feature: HostFeatureName,
  requires?: DaemonPermission,
): boolean {
  return useSessionStore((state) =>
    isHostOutdatedFor(state.sessions[serverId ?? ""]?.serverInfo, feature, requires),
  );
}

export function useHostMayHaveFeature(
  serverId: string | null | undefined,
  feature: HostFeatureName,
): boolean {
  return useSessionStore((state) =>
    hostMayHaveFeature(state.sessions[serverId ?? ""]?.serverInfo, feature),
  );
}
