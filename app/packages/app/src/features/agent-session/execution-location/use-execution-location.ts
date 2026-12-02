import { useMemo } from "react";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { hostDisplayName } from "@/hosts/host-display-name";
import { isAmbleCloudAvailable } from "@/features/cloud/amble-cloud";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { deriveExecutionLocation, type ExecutionLocation } from "./derive";

/**
 * Derived on every render from the host the pane is bound to, so a host switch can never
 * leave another workspace's label behind: there is no cached or asynchronous label.
 */
export function useExecutionLocation(
  serverId: string | null | undefined,
): ExecutionLocation | null {
  const hosts = useHosts();
  const local = useLocalDaemonServerIdState();
  const serverInfo = useSessionStore((state) =>
    serverId ? (state.sessions[serverId]?.serverInfo ?? null) : null,
  );
  const normalizedId = serverId?.trim() ?? "";
  const host = hosts.find((entry) => entry.serverId === normalizedId);
  const hostName = host ? hostDisplayName(host) : null;
  let isLocal: boolean | null = null;
  if (local.status === "resolved") {
    isLocal = local.serverId !== null && local.serverId === normalizedId;
  }
  const cloud = serverInfo?.cloudComputer ?? null;
  return useMemo(
    () =>
      deriveExecutionLocation({
        serverId,
        hostName,
        isLocal,
        serverInfoKnown: serverInfo !== null,
        cloudComputer: cloud ? { id: cloud.id, name: cloud.name } : null,
        cloudAvailable: isAmbleCloudAvailable(),
      }),
    [serverId, hostName, isLocal, serverInfo, cloud],
  );
}
