import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeatureMap } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";

/** Resolves target-owned access policy and the legacy reciprocal peer path. */
export function useCrossHostApproval(
  primaryServerId: string,
  eligibleServerIds?: readonly string[],
) {
  const registeredHosts = useHosts();
  const serverIds = useMemo(() => registeredHosts.map((host) => host.serverId), [registeredHosts]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const policySupport = useHostFeatureMap(serverIds, "hostRemoteAccessPolicy");
  const policyEligibleIds = useMemo(
    () =>
      serverIds.filter(
        (id) =>
          id !== primaryServerId &&
          statuses.get(id) === "online" &&
          policySupport.get(id) === true &&
          (!eligibleServerIds || eligibleServerIds.includes(id)),
      ),
    [eligibleServerIds, policySupport, primaryServerId, serverIds, statuses],
  );
  const { config: primaryConfig } = useDaemonConfig(primaryServerId);
  const [approvedServerIds, setApprovedServerIds] = useState<readonly string[]>([]);
  const [approvalUnavailable, setApprovalUnavailable] = useState(false);
  const approvalSequence = useRef(0);
  const approvalContext = useRef({
    primaryServerId,
    enabled: primaryConfig?.features?.peerCoordination === true,
    statuses,
    registeredHosts,
    eligibleServerIds,
    policyEligibleIds,
  });
  approvalContext.current = {
    primaryServerId,
    enabled: primaryConfig?.features?.peerCoordination === true,
    statuses,
    registeredHosts,
    eligibleServerIds,
    policyEligibleIds,
  };
  const refreshApproved = useCallback(async (): Promise<readonly string[] | null> => {
    const sequence = ++approvalSequence.current;
    const context = approvalContext.current;
    if (!context.enabled || context.statuses.get(primaryServerId) !== "online") {
      setApprovedServerIds([]);
      setApprovalUnavailable(context.policyEligibleIds.length === 0);
      return context.policyEligibleIds;
    }
    let connections: Array<{ peerServerId: string; state: string }>;
    try {
      const client = getHostRuntimeStore().getClient(primaryServerId);
      if (!client) throw new Error("Peer connection unavailable");
      connections = (await client.listPeerConnections()).connections;
    } catch {
      if (sequence !== approvalSequence.current) return null;
      setApprovedServerIds([]);
      setApprovalUnavailable(true);
      return context.policyEligibleIds;
    }
    if (
      sequence !== approvalSequence.current ||
      approvalContext.current.primaryServerId !== primaryServerId ||
      !approvalContext.current.enabled
    )
      return null;
    const latest = approvalContext.current;
    const candidates = connections
      .filter((connection) => connection.state === "connected")
      .map((connection) => connection.peerServerId)
      .filter(
        (id) =>
          latest.statuses.get(id) === "online" &&
          latest.registeredHosts.some((host) => host.serverId === id),
      )
      .filter((id) => !latest.eligibleServerIds || latest.eligibleServerIds.includes(id));
    const reciprocal = await Promise.all(
      candidates.map(async (id) => {
        try {
          const client = getHostRuntimeStore().getClient(id);
          if (!client) return null;
          const response = await client.listPeerConnections({ peerServerId: primaryServerId });
          return response.connections.some(
            (connection) =>
              connection.peerServerId === primaryServerId && connection.state === "connected",
          )
            ? id
            : null;
        } catch {
          return null;
        }
      }),
    );
    if (
      sequence !== approvalSequence.current ||
      approvalContext.current.primaryServerId !== primaryServerId ||
      !approvalContext.current.enabled
    )
      return null;
    const ids = reciprocal.filter((id): id is string => id !== null);
    setApprovedServerIds((current) =>
      current.length === ids.length && current.every((id, index) => id === ids[index])
        ? current
        : ids,
    );
    setApprovalUnavailable(false);
    return [...new Set([...ids, ...latest.policyEligibleIds])];
  }, [primaryServerId]);
  useEffect(() => {
    void refreshApproved();
    return () => {
      approvalSequence.current += 1;
    };
  }, [refreshApproved, primaryConfig?.features?.peerCoordination]);
  const eligibleOnlineIds = useMemo(
    () =>
      [...new Set([...approvedServerIds, ...policyEligibleIds])].filter(
        (id) =>
          statuses.get(id) === "online" && (!eligibleServerIds || eligibleServerIds.includes(id)),
      ),
    [approvedServerIds, eligibleServerIds, policyEligibleIds, statuses],
  );
  return {
    registeredHosts,
    serverIds,
    statuses,
    policyEligibleIds,
    primaryConfig,
    approvedServerIds,
    approvalUnavailable,
    refreshApproved,
    eligibleOnlineIds,
  };
}
