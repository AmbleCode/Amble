import { useSessionStore, selectAgentTimelineState } from "@/stores/session-store";

export interface SettledAssistantReply {
  id: string;
  text: string;
}

export function selectSettledAssistantReply(
  state: ReturnType<typeof useSessionStore.getState>,
  serverId: string,
  agentId: string,
): SettledAssistantReply | null {
  const session = state.sessions[serverId];
  const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
  if (!session || !agent) return null;
  if (agent.status === "running" || agent.status === "initializing") return null;
  const timeline = selectAgentTimelineState(session, agentId);
  if (timeline.status === "cold") return null;
  for (let index = timeline.items.length - 1; index >= 0; index -= 1) {
    const item = timeline.items[index]!;
    if (item.kind === "user_message") return null;
    if (item.kind === "assistant_message") {
      const text = item.text?.trim();
      return text ? { id: item.id, text } : null;
    }
  }
  return null;
}
