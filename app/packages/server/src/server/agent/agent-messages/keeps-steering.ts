import type { AgentPromptSource } from "./envelope.js";
import type { AgentReplySetting } from "./guidance.js";

/**
 * "Always steer" covers what a subagent sends its parent: the host's notices about an agent the
 * recipient watches, and messages from the recipient's own subagents.
 */
export function createKeepsSteering(input: {
  setting(): AgentReplySetting | undefined;
  parentOf(agentId: string): string | null;
}): (recipientId: string, source: AgentPromptSource | null) => boolean {
  return (recipientId, source) => {
    if ((input.setting() ?? "always-steer") !== "always-steer") return false;
    if (source?.kind === "agent-notification") return true;
    return source?.kind === "agent-message" && input.parentOf(source.agentId) === recipientId;
  };
}
