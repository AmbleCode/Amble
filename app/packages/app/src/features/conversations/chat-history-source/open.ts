import { useCallback } from "react";
import {
  buildDraftChatHistoryTabTarget,
  buildSentChatHistoryTabTarget,
  type ChatHistoryOpenRequest,
} from "@/chat-history/model";
import type { WorkspaceComposerAttachment } from "@/attachments/types";
import { useOptionalPaneContext } from "@/panels/pane-context";
import type { ChatHistoryTabTarget } from "@/workspace-tabs/model";

/**
 * Opens the source conversation of a sent chat history pill in a read-only tab. An embed has no
 * workspace tabs, so there the pill opens nothing.
 */
export function useOpenSentChatHistory(agentId: string | undefined) {
  const openTab = useOptionalPaneContext()?.openTab;
  return useCallback(
    ({ messageKey, attachment }: ChatHistoryOpenRequest) => {
      if (!agentId || !openTab) return;
      openTab(buildSentChatHistoryTabTarget({ agentId, messageId: messageKey, attachment }));
    },
    [agentId, openTab],
  );
}

/** Opens a composer draft's chat history attachment; false when it is another kind. */
export function openDraftChatHistory(
  attachment: WorkspaceComposerAttachment,
  openTab: ((target: ChatHistoryTabTarget) => void) | undefined,
): boolean {
  if (attachment.kind !== "chat_history") return false;
  openTab?.(buildDraftChatHistoryTabTarget(attachment));
  return true;
}
