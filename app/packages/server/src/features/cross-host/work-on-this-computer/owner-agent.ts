// Whose agent is asking. A computer's saved "don't ask again" permissions belong to the owner's
// own agents; one driven by a shared-chat guest or a limited device is asked every time.
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";

export interface OwnerAgentFacts {
  getAgent(agentId: string): { owner?: AgentOwner; labels?: Record<string, string> } | null;
  isGuestTurn?(agentId: string): boolean;
  isOwnerHeld?(owner: AgentOwner | undefined): boolean;
  /** The chat's latest message from a person came from a limited device. */
  startedByLimitedDevice?(agentId: string): boolean;
}

/** The chat and every chat it was started from must be the owner's. Anything unknown is not. */
export function isOwnersOwnAgent(facts: OwnerAgentFacts, agentId: string): boolean {
  const seen = new Set<string>();
  for (let id: string | null = agentId; id && !seen.has(id); ) {
    seen.add(id);
    const agent = facts.getAgent(id);
    if (!agent) return false;
    if (facts.isGuestTurn?.(id) || facts.startedByLimitedDevice?.(id)) return false;
    if (agent.owner && facts.isOwnerHeld?.(agent.owner) !== true) return false;
    id = agent.labels ? getParentAgentIdFromLabels(agent.labels) : null;
  }
  return true;
}
