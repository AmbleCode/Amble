import type { BotPanelActivityKind, BotPanelSettingsGroup } from "../bot-panel";
import type { Dot, DotChat, DotsData } from "../model";
import type { BotPanelContainerProps } from "./connected-bot-panel";

/** What a conversation hands the Bot dock; the dock adds the host, agent and open state. */
export type ConversationBotPanel = Pick<
  BotPanelContainerProps,
  "dot" | "data" | "chat" | "hostLabel" | "actions"
>;

export type FooterPanelKind =
  | "memories"
  | "learning"
  | "schedules"
  | "responsibilities"
  | "connections";

/**
 * Connects the panel's controls to the owners that already exist: Specialist settings groups,
 * the footer panels, the saved-chat opener and the per-chat stop/delete action. No authority or
 * state moves; every callback is one of those owners' entry points.
 */
export function conversationBotPanel(input: {
  dot: Dot;
  data: DotsData;
  chat: DotChat | null;
  hosts: readonly { serverId: string; label: string }[];
  fallbackHostLabel: string;
  editDot(dotId: string, group?: Exclude<BotPanelSettingsGroup, "all">): void;
  openPanel(kind: FooterPanelKind, dotId: string, chatId?: string): void;
  openChat(chat: DotChat): void;
  deleteChat?(chat: DotChat): Promise<void>;
  archiveChat?(chat: DotChat): Promise<boolean>;
}): ConversationBotPanel {
  const { dot, chat } = input;
  const deleteChat = input.deleteChat;
  const archiveChat = input.archiveChat;
  const linkedChatId =
    chat?.serverId && chat.workspaceId && chat.agentId ? chat.draftId : undefined;
  return {
    dot,
    data: input.data,
    chat,
    hostLabel: (serverId) =>
      input.hosts.find((host) => host.serverId === serverId)?.label || input.fallbackHostLabel,
    actions: {
      openSettings: (group) =>
        group === "all" ? input.editDot(dot.id) : input.editDot(dot.id, group),
      openActivity: (kind: BotPanelActivityKind) => {
        if (kind === "responsibilities") input.openPanel("responsibilities", dot.id, chat?.draftId);
        else if (kind === "memories") input.openPanel("memories", dot.id, linkedChatId);
        else input.openPanel("schedules", dot.id);
      },
      openLearning: () => input.openPanel("learning", dot.id, linkedChatId),
      openConnections: () => input.openPanel("connections", dot.id, linkedChatId),
      openChat: input.openChat,
      ...(deleteChat ? { deleteChat: (target: DotChat) => void deleteChat(target) } : {}),
      ...(archiveChat ? { archiveChat } : {}),
    },
  };
}
