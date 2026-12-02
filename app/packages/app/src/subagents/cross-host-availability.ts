import { useSubagentRowsWithCrossHost } from "./cross-host-agents";
import type { SubagentRow } from "./select";

/** True when the chat lists at least one child on another connected computer. */
export function useHasCrossHostAgents(
  serverId: string,
  parentAgentId: string,
  rows: SubagentRow[],
): boolean {
  return useSubagentRowsWithCrossHost(serverId, parentAgentId, rows).some(
    (row) => row.kind === "paseo" && row.address.serverId !== serverId,
  );
}
