import type { Agent } from "@/stores/session-store";
import { workspaceAgentStatus } from "@/utils/workspace-agent-activity";

export interface HiddenRunningWorkspaceChatsInput {
  agents: ReadonlyMap<string, Agent>;
  workspaceId: string;
  hiddenAgentIds: ReadonlySet<string>;
  movedAgentIds?: ReadonlySet<string>;
  /** Agent tabs already represented in this workspace's layout. */
  openAgentIds?: ReadonlySet<string>;
  /** Orphan detection needs the complete directory; a partial read would guess. */
  agentsHydrated?: boolean;
}

/**
 * A subagent is orphaned when this host's directory no longer contains its parent, so no Subagents
 * track can reveal it. Cross-host children carry no parent label and are not affected.
 */
function isOrphanedSubagent(agent: Agent, agents: ReadonlyMap<string, Agent>): boolean {
  const parentAgentId = agent.parentAgentId;
  return parentAgentId !== null && parentAgentId.length > 0 && !agents.has(parentAgentId);
}

/**
 * Hidden chats in one workspace that still have work in flight. A chat that was moved to another
 * window is not hidden here: that window owns its view. A running orphaned subagent counts as
 * hidden because it has no other route, unless its tab is already open here.
 */
export function selectHiddenRunningWorkspaceChatIds(
  input: HiddenRunningWorkspaceChatsInput,
): string[] {
  const agentIds: string[] = [];
  for (const agent of input.agents.values()) {
    if (agent.archivedAt || agent.workspaceId !== input.workspaceId) continue;
    if (input.movedAgentIds?.has(agent.id)) continue;
    const status = workspaceAgentStatus(agent);
    if (status !== "running" && status !== "initializing") continue;
    const hidden = input.hiddenAgentIds.has(agent.id);
    const orphaned =
      input.agentsHydrated === true &&
      isOrphanedSubagent(agent, input.agents) &&
      !input.openAgentIds?.has(agent.id);
    if (!hidden && !orphaned) continue;
    agentIds.push(agent.id);
  }
  return agentIds;
}
