import { useSessionStore } from "@/stores/session-store";
import type { SubagentRow } from "./select";

/** True while any of these chats holds a permission request or question for the person. */
export function useSubagentNeedsAnswer(rows: readonly SubagentRow[]): boolean {
  return useSessionStore((state) =>
    rows.some((row) => {
      if (row.kind !== "paseo") return false;
      const session = state.sessions[row.address.serverId];
      const agent = session?.agents.get(row.id) ?? session?.agentDetails.get(row.id);
      if (!agent) return false;
      return agent.pendingPermissions.length > 0 || agent.attentionReason === "permission";
    }),
  );
}
