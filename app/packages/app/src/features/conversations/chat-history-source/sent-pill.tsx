import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { getAgentAttachmentPillContent } from "@/attachments/attachment-pill-content";
import { AttachmentFrame, AttachmentLabel } from "@/components/attachment-pill";
import { isChatHistoryAttachment, type ChatHistoryOpenRequest } from "@/chat-history/model";
import type { AgentAttachment } from "@getpaseo/protocol/messages";

function SentChatHistoryPill({
  attachment,
  messageKey,
  onOpen,
}: {
  attachment: ChatHistoryOpenRequest["attachment"];
  messageKey: string;
  onOpen: (request: ChatHistoryOpenRequest) => void;
}) {
  const { t } = useTranslation();
  const content = getAgentAttachmentPillContent(attachment, t);
  const handlePress = useCallback(() => {
    onOpen({ messageKey, attachment });
  }, [attachment, messageKey, onOpen]);
  return (
    <AttachmentFrame
      onPress={handlePress}
      accessibilityLabel={t("chatHistory.open")}
      testID="user-message-chat-history-attachment"
    >
      <AttachmentLabel icon={content.icon} title={content.title} subtitle={content.subtitle} />
    </AttachmentFrame>
  );
}

/**
 * The openable pill for a sent chat history attachment, or null when the attachment is another
 * kind or the stream owner supplied no way to open it. The caller renders its normal pill then.
 */
export function renderSentChatHistoryPill(input: {
  attachment: AgentAttachment;
  index: number;
  messageKey?: string;
  onOpen?: (request: ChatHistoryOpenRequest) => void;
}) {
  const { attachment, index, messageKey, onOpen } = input;
  if (!isChatHistoryAttachment(attachment) || !messageKey || !onOpen) return null;
  return (
    <SentChatHistoryPill
      key={`chat_history:${index}`}
      attachment={attachment}
      messageKey={messageKey}
      onOpen={onOpen}
    />
  );
}
