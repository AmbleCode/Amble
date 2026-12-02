import type { FetchAgentsEntry } from "@getpaseo/client/internal/daemon-client";
import type { Agent } from "@/stores/session-store";
import { normalizeAgentSnapshot } from "@/utils/agent-snapshots";

/** Remember authorized history before opening a pinned tab in the active directory. */
export function openArchivedChat(
  entry: FetchAgentsEntry,
  serverId: string | null,
  operations: {
    rememberDetail: (agent: Agent) => void;
    navigate: (agentId: string, workspaceId?: string) => void;
  },
) {
  if (!serverId) return;
  const detail = normalizeAgentSnapshot(entry.agent, serverId);
  operations.rememberDetail(detail);
  operations.navigate(detail.id, detail.workspaceId);
}
