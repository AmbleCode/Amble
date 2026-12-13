import { useEffect, useSyncExternalStore } from "react";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { useSessionStore } from "@/stores/session-store";
import { dotsRepository } from "./device-store";
import type { DotsData } from "./model";

/**
 * The name of the Bot an agent belongs to, or null for any other agent and for a Bot this device no
 * longer has. The agent's label says which Bot it is; a chat started before that label existed is
 * found in the Bot's own chat list.
 */
export function botSenderName(
  data: DotsData,
  sender: { agentId: string; serverId?: string; labels?: Record<string, string> },
): string | null {
  const dotId =
    readBotAgentDescriptor(sender.labels)?.dotId ??
    data.chats.find(
      (chat) =>
        chat.agentId === sender.agentId &&
        (!chat.serverId || !sender.serverId || chat.serverId === sender.serverId),
    )?.dotId;
  return data.dots.find((dot) => dot.id === dotId)?.name.trim() || null;
}

/** The Bots saved on this device, loading them the first time a message needs one. */
export function useBotsData(): DotsData {
  useEffect(() => {
    void dotsRepository.load();
  }, []);
  return useSyncExternalStore(
    dotsRepository.subscribe,
    () => dotsRepository.getSnapshot().data,
    () => dotsRepository.getSnapshot().data,
  );
}

/** Follows renames, so messages already in a chat show the Bot's current name. */
export function useBotSenderName(
  agentId: string | undefined,
  serverId: string | undefined,
): string | null {
  const data = useBotsData();
  const labels = useSessionStore((state) => {
    const session = serverId ? state.sessions[serverId] : undefined;
    if (!session || !agentId) return undefined;
    return (session.agents.get(agentId) ?? session.agentDetails.get(agentId))?.labels;
  });
  return agentId ? botSenderName(data, { agentId, serverId, labels }) : null;
}

/** The detail of an agent's "finished" or "needs permission" row, named after its Bot. */
export function useNotificationSenderDetail(
  detail: ToolCallDetail | undefined,
  metadata: Record<string, unknown> | undefined,
  serverId: string | undefined,
): ToolCallDetail | undefined {
  const agentId = metadata?.senderAgentId;
  const host = metadata?.senderServerId;
  const name = useBotSenderName(
    typeof agentId === "string" ? agentId : undefined,
    typeof host === "string" ? host : serverId,
  );
  return name && detail?.type === "plain_text" ? { ...detail, label: name } : detail;
}
