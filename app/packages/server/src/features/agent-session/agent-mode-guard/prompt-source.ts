import type { AgentPromptSource } from "../../../server/agent/agent-messages/envelope.js";

/**
 * The agent that sent a message, or undefined for a host-generated source such as a pull
 * request watch, which has no sending agent to authorize. Agent-to-agent authorization
 * runs only when this returns an id.
 */
export function promptSourceAgentId(source: AgentPromptSource | undefined): string | undefined {
  return source && source.kind !== "change-request-update" ? source.agentId : undefined;
}
