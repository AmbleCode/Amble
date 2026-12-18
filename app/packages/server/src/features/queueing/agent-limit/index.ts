import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { createAgentStartGate, type AgentStartGate } from "./gate.js";

export { createAgentStartGate, type AgentStartGate, type AgentStartSlot } from "./gate.js";

/** The gate over this daemon's chats. Internal helpers (titles, summaries) take no slot. */
export function createHostAgentStartGate(input: {
  manager: Pick<AgentManager, "listAgents" | "hasInFlightRun" | "hasPendingPermissions">;
  limit(): number | undefined;
}): AgentStartGate {
  const { manager } = input;
  return createAgentStartGate({
    limit: () => input.limit() ?? 0,
    agents: () =>
      manager.listAgents().map((agent) => ({
        id: agent.id,
        parentId: getParentAgentIdFromLabels(agent.labels),
        running: manager.hasInFlightRun(agent.id),
        waitingOnPerson: manager.hasPendingPermissions(agent.id),
      })),
  });
}
export { createInitialPromptHold, type InitialPromptHold } from "./initial-prompt.js";
