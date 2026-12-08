import type { AgentAttachment } from "@getpaseo/protocol/messages";

/** The title a Bot's first-message context has always travelled under. */
export const CONVERSATION_CONTEXT_ATTACHMENT_TITLE = "Specialist context";

/**
 * A Bot chat's saved first-message context (its instructions, source and selected page) rides with
 * the message as one plain-text attachment. The host, not this device, decides what the context
 * grants; the attachment is reference text for the first prompt only. Sending the same context
 * twice would repeat it in the transcript, so an identical attachment is left alone.
 */
export function withConversationContextAttachments(input: {
  attachments?: AgentAttachment[];
  context?: string;
}): AgentAttachment[] | undefined {
  if (!input.context) return input.attachments;
  const alreadyAttached = input.attachments?.some(
    (attachment) =>
      attachment.type === "text" &&
      attachment.title === CONVERSATION_CONTEXT_ATTACHMENT_TITLE &&
      attachment.text === input.context,
  );
  if (alreadyAttached) return input.attachments;
  return [
    ...(input.attachments ?? []),
    {
      type: "text",
      mimeType: "text/plain",
      title: CONVERSATION_CONTEXT_ATTACHMENT_TITLE,
      text: input.context,
    },
  ];
}
