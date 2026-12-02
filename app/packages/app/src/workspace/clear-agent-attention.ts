import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { shouldClearAgentAttention } from "@/utils/agent-attention";

/**
 * Clears an agent's unread attention when the user explicitly selects its tab.
 *
 * Pane-focus clearing (`focus-entry`) only fires on a focus transition and is suppressed when
 * attention arrived while the agent was already being viewed, so re-selecting the tab of a
 * finished agent could never mark it read. An explicit tab press is an unambiguous read signal.
 */
export function clearAgentAttentionOnSelect(serverId: string, agentId: string): void {
  const session = useSessionStore.getState().sessions[serverId];
  const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId) ?? null;
  if (!agent) {
    return;
  }
  if (
    !shouldClearAgentAttention({
      agentId,
      isConnected: true,
      requiresAttention: agent.requiresAttention,
      attentionReason: agent.attentionReason,
      trigger: "tab-select",
    })
  ) {
    return;
  }
  const client = getHostRuntimeStore().getClient(serverId);
  if (!client) {
    return;
  }
  void client.clearAgentAttention(agentId).catch(() => {});
}
