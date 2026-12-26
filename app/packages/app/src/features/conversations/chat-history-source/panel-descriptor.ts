import History from "lucide-react-native/icons/rotate-ccw-clock";
import { useTranslation } from "react-i18next";
import type { PanelDescriptor } from "@/panels/panel-registry";
import { useSessionStore } from "@/stores/session-store";
import type { ChatHistoryTabTarget } from "@/workspace-tabs/model";

export function useSourceAgentTitle(serverId: string, agentId: string | undefined): string | null {
  return useSessionStore((state) => {
    if (!agentId) return null;
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.title?.trim() || null;
  });
}

/**
 * The tab title is inexpensive and needed when the tab strip renders. Keep it
 * apart from the panel body so importing the public chat-history entry does not
 * pull the agent stream into the app shell.
 */
export function useChatHistoryDescriptor(
  target: ChatHistoryTabTarget,
  context: { serverId: string },
): PanelDescriptor {
  const { t } = useTranslation();
  const label = t("chatHistory.title");
  const sourceTitle = useSourceAgentTitle(context.serverId, target.source?.agentId);
  return {
    label,
    subtitle: sourceTitle ?? "",
    tooltip: sourceTitle ? `${label} · ${sourceTitle}` : label,
    titleState: "ready",
    icon: History,
    statusBucket: null,
  };
}
