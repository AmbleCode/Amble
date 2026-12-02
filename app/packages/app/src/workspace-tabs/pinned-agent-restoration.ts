import type { Agent } from "@/stores/session-store";
import { normalizeWorkspaceOpaqueId } from "@/utils/workspace-identity";

/** An active-only directory cannot establish that an unknown historical chat is foreign. */
export function pendingPinnedAgentIds(input: {
  pinnedAgentIds: Iterable<string>;
  knownAgentIds: ReadonlySet<string>;
}): Set<string> {
  return new Set([...input.pinnedAgentIds].filter((id) => !input.knownAgentIds.has(id)));
}

export async function restorePinnedAgent(input: {
  agentId: string;
  workspaceId: string;
  isCurrent: () => boolean;
  fetch: () => Promise<Agent | null>;
  accept: (agent: Agent) => void;
  reject: () => void;
}): Promise<void> {
  if (!input.isCurrent()) return;
  try {
    const agent = await input.fetch();
    if (!input.isCurrent()) return;
    if (
      !agent ||
      agent.id !== input.agentId ||
      normalizeWorkspaceOpaqueId(agent.workspaceId) !==
        normalizeWorkspaceOpaqueId(input.workspaceId)
    ) {
      input.reject();
      return;
    }
    input.accept(agent);
  } catch {
    // A connection/permission failure does not prove deletion. Keep saved work;
    // the conversation's existing lookup owner supplies failure and retry UI.
  }
}
