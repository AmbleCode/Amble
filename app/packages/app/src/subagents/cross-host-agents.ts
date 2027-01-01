import { useEffect, useMemo, useSyncExternalStore } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { createdCrossHostAgents } from "./cross-host-children";
import { crossHostDirectoryAgents, crossHostDirectoryState } from "./cross-host-model";
import { hasBusyDescendant, toSubagentRow, type SubagentRow } from "./select";
import { compareSubagentRows, indexChildAgents } from "./waiting";

/** Row identity across computers: provider rows are scoped to the chat's own computer. */
export function subagentRowKey(row: SubagentRow, serverId: string): string {
  return row.kind === "paseo" ? `${row.address.serverId}:${row.id}` : `${serverId}:${row.id}`;
}

/**
 * The children the current chat started, local and cross-host together, with computers that are
 * not online left out. Cross-host creations come from the chat's own creation receipts, so prior
 * collaborators and a computer's other agents never appear.
 *
 * `rows` are the label-derived rows; they are kept, only offline remote ones are hidden.
 */
export function useSubagentRowsWithCrossHost(
  serverId: string,
  parentAgentId: string,
  rows: SubagentRow[],
): SubagentRow[] {
  const runtime = getHostRuntimeStore();
  const version = useSyncExternalStore(
    (onChange) => runtime.subscribeAll(onChange),
    () => runtime.getVersion(),
    () => 0,
  );
  const sessions = useSessionStore((state) => state.sessions);
  const parent = sessions[serverId];
  const tail = parent?.agentStreamTail?.get(parentAgentId);
  const head = parent?.agentStreamHead?.get(parentAgentId);
  const parentLabels = parent?.agents.get(parentAgentId)?.labels;

  // Directory reads are demand-driven: ask only for computers this chat created children on, and
  // only once their agent access (read and write) is known.
  const demandHosts = useMemo(() => {
    const hostIds: string[] = [];
    for (const hostId of createdCrossHostAgents(
      [...(tail ?? []), ...(head ?? [])],
      parentLabels,
    ).keys()) {
      const info = sessions[hostId]?.serverInfo;
      const snapshot = runtime.getSnapshot(hostId);
      if (
        hostId !== serverId &&
        snapshot?.connectionStatus === "online" &&
        snapshot.client === sessions[hostId]?.client &&
        info?.serverId === hostId &&
        info.permissions?.includes("workspace.read") &&
        info.permissions.includes("workspace.write")
      ) {
        hostIds.push(hostId);
      }
    }
    return hostIds.sort().join(",");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, serverId, tail, head, parentLabels, version, runtime]);
  useEffect(() => {
    const releases = demandHosts
      ? demandHosts.split(",").map((hostId) => runtime.acquireDirectoryDemand(hostId))
      : [];
    return () => releases.forEach((release) => release());
  }, [demandHosts, runtime]);

  return useMemo(() => {
    const isOnline = (hostId: string): boolean =>
      hostId === serverId || runtime.getSnapshot(hostId)?.connectionStatus === "online";
    const children = createdCrossHostAgents([...(tail ?? []), ...(head ?? [])], parentLabels);
    const merged = rows.filter((row) => row.kind !== "paseo" || isOnline(row.address.serverId));
    const seen = new Set(merged.map((row) => subagentRowKey(row, serverId)));
    for (const [hostId, childIds] of children) {
      if (hostId === serverId || !isOnline(hostId)) continue;
      const session = sessions[hostId];
      const state = crossHostDirectoryState(hostId, session, runtime.getSnapshot(hostId));
      const childrenByParent = indexChildAgents(session?.agents ?? new Map());
      for (const agent of crossHostDirectoryAgents(state, session, childIds)) {
        const busy = hasBusyDescendant({ sessions }, agent);
        const row = toSubagentRow(agent, childrenByParent, busy);
        const key = subagentRowKey(row, serverId);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(row);
      }
    }
    if (merged.length === rows.length && merged.every((row, index) => row === rows[index])) {
      return rows;
    }
    return merged.sort(compareSubagentRows);
    // `version` invalidates on connection changes the snapshot reads depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sessions, serverId, tail, head, parentLabels, version]);
}
