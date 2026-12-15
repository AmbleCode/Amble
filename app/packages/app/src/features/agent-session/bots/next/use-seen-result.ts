// A finished or failed run stops being reported once the person has seen it. Opening its chat marks
// it read through the agent panel's own focus rule; this covers the run that ends while its chat is
// already on screen, or that was covered when the chat was opened.
import { useEffect, useSyncExternalStore } from "react";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { hasActiveOverlay, subscribeOverlays } from "@/keyboard";
import { useSessionStore } from "@/stores/session-store";
import { clearAgentAttentionOnSelect } from "@/workspace/clear-agent-attention";
import type { BotsConversationSelection } from "../conversation-panel";

export function useSeenResult(
  /** The chat shown, or null for the start composer. */
  chat: Pick<BotsConversationSelection, "serverId" | "target"> | null,
  /** This chat is drawn for the person: the Bots screen is in front and nothing covers it. */
  onScreen: boolean,
) {
  const serverId = chat?.serverId ?? null;
  const agentId = chat?.target?.kind === "agent" ? chat.target.agentId : null;
  const appVisible = useAppActivelyVisible();
  const covered = useSyncExternalStore(subscribeOverlays, hasActiveOverlay, hasActiveOverlay);
  // One value per unseen run, so a later run in the same chat is marked read too. It waits for the
  // chat's history, as a result that has not loaded has not been seen.
  const unseen = useSessionStore((state) => {
    const session = state.sessions[serverId ?? ""];
    const agent = session?.agents.get(agentId ?? "") ?? session?.agentDetails?.get(agentId ?? "");
    if (!session || !agent?.requiresAttention) return null;
    const synced = session.agentHistorySyncGeneration?.get(agentId ?? "");
    if (synced !== session.historySyncGeneration) return null;
    return `${agent.attentionReason}:${agent.attentionTimestamp?.getTime() ?? 0}`;
  });
  useEffect(() => {
    if (!unseen || !onScreen || !appVisible || covered || !serverId || !agentId) return;
    clearAgentAttentionOnSelect(serverId, agentId);
  }, [agentId, appVisible, covered, onScreen, serverId, unseen]);
}
