import type { AgentManager } from "../../../../server/agent/agent-manager.js";

/**
 * Stops a conversation's run when its Bots access changes. An unloaded conversation (idle, or
 * waiting for its next scheduled run) has nothing to stop, and the manager throws for it; that
 * must not turn an already saved grant or revocation into a failure.
 */
export async function cancelBotsAgentRun(
  agents: Pick<AgentManager, "cancelAgentRun" | "getAgent">,
  agentId: string,
): Promise<void> {
  try {
    await agents.cancelAgentRun(agentId);
  } catch (error) {
    if (agents.getAgent(agentId)) throw error;
  }
}
