import { isWorkspaceRootAgent } from "@/subagents/policies";
import type { Agent } from "@/stores/session-store";
import { deriveSidebarStateBucket } from "@/utils/sidebar-agent-state";
import { workspaceAgentStatus } from "@/utils/workspace-agent-activity";

export const FINISHED_CHAT_IDLE_GRACE_MS = 5 * 60_000;

export interface CloseFinishedChatsOutcome {
  closedAgentIds: string[];
  failures: Array<{ agentId: string; error: unknown }>;
}

interface FinishedWorkspaceChatsInput {
  agents: ReadonlyMap<string, Agent>;
  workspaceId: string;
  runningProviderParentAgentIds?: ReadonlySet<string>;
  now?: number;
}

interface WorkspaceChatInput {
  agent: Agent;
  parentAgent: Agent | undefined;
  workspaceId: string;
  hasRunningSubagents: boolean;
}

/** Archiving a chat stops its background work, including work waiting for its next run. */
function hasBackgroundWork(agent: Agent): boolean {
  return (agent.backgroundWork?.count ?? 0) > 0;
}

/** Follow attachment rather than workspace placement, including nested children. */
function agentsWithRunningSubagents(input: FinishedWorkspaceChatsInput): ReadonlySet<string> {
  const parents = new Set<string>();
  const addAncestors = (parentId: string | null | undefined) => {
    while (parentId && !parents.has(parentId)) {
      const parent = input.agents.get(parentId);
      if (!parent || parent.archivedAt) break;
      parents.add(parentId);
      parentId = parent.parentAgentId;
    }
  };
  for (const agent of input.agents.values()) {
    if (agent.archivedAt) continue;
    const status = workspaceAgentStatus(agent);
    if (status === "running" || status === "initializing" || hasBackgroundWork(agent))
      addAncestors(agent.parentAgentId);
  }
  for (const parentId of input.runningProviderParentAgentIds ?? []) addAncestors(parentId);
  return parents;
}

/**
 * A finished workspace chat is a root agent of that workspace that is idle or closed and that the
 * sidebar would show as done: no open turn, no pending permission, and no unread attention.
 * Archived agents and same-workspace subagents are excluded — subagents live in their parent's
 * track. A chat with background work stays open, as does the parent of one. Attached running or
 * initializing descendants keep their parent open. Recent activity
 * must have been quiet for the full idle grace period, even if a turn is temporarily closed.
 */
function finishedWorkspaceChatEligibleAt(input: WorkspaceChatInput): number | null {
  const { agent, parentAgent, workspaceId } = input;
  if (agent.archivedAt || agent.workspaceId !== workspaceId || input.hasRunningSubagents) {
    return null;
  }
  if (hasBackgroundWork(agent)) {
    return null;
  }
  if (!isWorkspaceRootAgent(agent, parentAgent)) {
    return null;
  }
  const status = workspaceAgentStatus(agent);
  if (status !== "idle" && status !== "closed") {
    return null;
  }
  if (
    deriveSidebarStateBucket({
      status,
      pendingPermissionCount: agent.pendingPermissions.length,
      requiresAttention: agent.requiresAttention,
      attentionReason: agent.attentionReason,
    }) !== "done"
  ) {
    return null;
  }
  const lastActivityAt = Math.max(
    agent.createdAt.getTime(),
    agent.updatedAt.getTime(),
    agent.lastActivityAt.getTime(),
    agent.lastUserMessageAt?.getTime() ?? 0,
  );
  return Number.isFinite(lastActivityAt) ? lastActivityAt + FINISHED_CHAT_IDLE_GRACE_MS : null;
}

export function isFinishedWorkspaceChat(input: WorkspaceChatInput & { now?: number }): boolean {
  const eligibleAt = finishedWorkspaceChatEligibleAt(input);
  return eligibleAt !== null && eligibleAt <= (input.now ?? Date.now());
}

export function selectFinishedWorkspaceChats(input: FinishedWorkspaceChatsInput): {
  agentIds: string[];
  nextEligibilityAt: number | null;
} {
  const agentIds: string[] = [];
  let nextEligibilityAt: number | null = null;
  const now = input.now ?? Date.now();
  const parentsWithRunningSubagents = agentsWithRunningSubagents(input);
  for (const agent of input.agents.values()) {
    const parentAgent = agent.parentAgentId ? input.agents.get(agent.parentAgentId) : undefined;
    const eligibleAt = finishedWorkspaceChatEligibleAt({
      agent,
      parentAgent,
      workspaceId: input.workspaceId,
      hasRunningSubagents: parentsWithRunningSubagents.has(agent.id),
    });
    if (eligibleAt === null) continue;
    if (eligibleAt <= now) {
      agentIds.push(agent.id);
    } else if (nextEligibilityAt === null || eligibleAt < nextEligibilityAt) {
      nextEligibilityAt = eligibleAt;
    }
  }
  return { agentIds, nextEligibilityAt };
}

export function selectFinishedWorkspaceChatIds(input: FinishedWorkspaceChatsInput): string[] {
  return selectFinishedWorkspaceChats(input).agentIds;
}

export function countFinishedWorkspaceChats(input: FinishedWorkspaceChatsInput): number {
  return selectFinishedWorkspaceChatIds(input).length;
}

/**
 * Archives one chat at a time. Sequential on purpose: each archive closes a provider runtime and
 * cascades to managed children, and a partial failure should leave the remaining chats untouched
 * and retryable from the same menu item.
 */
export async function runCloseFinishedChats(
  agentIds: readonly string[],
  archiveAgent: (agentId: string) => Promise<unknown>,
  isStillFinished: (agentId: string) => boolean,
): Promise<CloseFinishedChatsOutcome> {
  const outcome: CloseFinishedChatsOutcome = { closedAgentIds: [], failures: [] };
  for (const agentId of agentIds) {
    if (!isStillFinished(agentId)) continue;
    try {
      await archiveAgent(agentId);
      outcome.closedAgentIds.push(agentId);
    } catch (error) {
      outcome.failures.push({ agentId, error });
    }
  }
  return outcome;
}
