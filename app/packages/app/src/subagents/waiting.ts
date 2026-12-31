import type { AgentAddress } from "@getpaseo/protocol/addresses";
import type { Agent } from "@/stores/session-store";

/** A card only the owner can answer, held by a subagent or by something it started. */
export interface SubagentWaiting {
  /** The chat that holds the card. */
  address: AgentAddress;
  /** The card's own question, when it has one. */
  title: string | null;
}

/** Children by parent id, for walking down from a subagent on one computer. */
export function indexChildAgents(agents: ReadonlyMap<string, Agent>): Map<string, Agent[]> {
  const children = new Map<string, Agent[]>();
  for (const agent of agents.values()) {
    if (!agent.parentAgentId || agent.archivedAt) continue;
    const siblings = children.get(agent.parentAgentId);
    if (siblings) siblings.push(agent);
    else children.set(agent.parentAgentId, [agent]);
  }
  return children;
}

/**
 * The card this subagent, or else its nearest descendant, is waiting on. A nested subagent is not
 * listed beside its grandparent, so the row in between has to say it.
 */
export function findSubagentWaiting(
  agent: Agent,
  childrenByParent?: ReadonlyMap<string, readonly Agent[]>,
): SubagentWaiting | null {
  const seen = new Set([agent.id]);
  const queue = [agent];
  for (let index = 0; index < queue.length; index += 1) {
    const candidate = queue[index];
    const request = candidate.pendingPermissions?.[0];
    if (request) {
      return {
        address: { serverId: candidate.serverId, agentId: candidate.id },
        title: request.title?.trim() || null,
      };
    }
    for (const child of childrenByParent?.get(candidate.id) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      queue.push(child);
    }
  }
  return null;
}

/** Waiting on the owner first, then oldest first. */
export function compareSubagentRows(
  left: { createdAt: Date; waiting?: SubagentWaiting | null },
  right: { createdAt: Date; waiting?: SubagentWaiting | null },
): number {
  const waiting = Number(Boolean(right.waiting)) - Number(Boolean(left.waiting));
  return waiting || left.createdAt.getTime() - right.createdAt.getTime();
}
