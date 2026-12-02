import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SessionOutboundMessage } from "../../../../server/messages.js";

function withoutDescriptor<T>(agent: T): T {
  if (
    typeof agent !== "object" ||
    !agent ||
    !("labels" in agent) ||
    typeof agent.labels !== "object" ||
    !agent.labels ||
    !(SONG_AGENT_DESCRIPTOR_LABEL in agent.labels)
  )
    return agent;
  const labels: Record<string, unknown> = { ...agent.labels };
  delete labels[SONG_AGENT_DESCRIPTOR_LABEL];
  return { ...agent, labels };
}

function agentPayload<T extends { payload: object }>(message: T): T {
  const payload = message.payload;
  if (!("agent" in payload)) return message;
  return { ...message, payload: { ...payload, agent: withoutDescriptor(payload.agent) } };
}

/** Developer egress only. Canonical chat access and explicitly published definitions keep their owners. */
export function redactBotsAgentDiscovery(message: SessionOutboundMessage): SessionOutboundMessage;
export function redactBotsAgentDiscovery(message: null): null;
export function redactBotsAgentDiscovery(
  message: SessionOutboundMessage | null,
): SessionOutboundMessage | null {
  if (!message) return null;
  if (message.type === "fetch_agents_response" || message.type === "fetch_agent_history_response")
    return {
      ...message,
      payload: {
        ...message.payload,
        entries: message.payload.entries.map((entry) => ({
          ...entry,
          agent: withoutDescriptor(entry.agent),
        })),
      },
    };
  if (message.type === "agent_update" && message.payload.kind === "upsert")
    return {
      ...message,
      payload: { ...message.payload, agent: withoutDescriptor(message.payload.agent) },
    };
  if (message.type === "fetch_agent_response") return agentPayload(message);
  if (message.type === "fetch_agent_timeline_response") return agentPayload(message);
  if (message.type === "cancel_agent_response") return agentPayload(message);
  if (message.type === "agent_status")
    return {
      ...message,
      payload: { ...message.payload, info: withoutDescriptor(message.payload.info) },
    };
  if (message.type === "clear_agent_attention_response")
    return {
      ...message,
      payload: { ...message.payload, agents: message.payload.agents.map(withoutDescriptor) },
    };
  if (message.type === "wait_for_finish_response" && message.payload.final)
    return {
      ...message,
      payload: { ...message.payload, final: withoutDescriptor(message.payload.final) },
    };
  if (message.type === "status") return agentPayload(message);
  return message;
}
