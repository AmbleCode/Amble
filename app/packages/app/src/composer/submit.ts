// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import { i18n } from "@/i18n/i18next";
import { composerSubmissionText } from "./provider-commands";

export type AgentInputSubmitResult = "noop" | "queued" | "submitted" | "failed";

export interface AgentInputSubmitActionInput<TAttachment> {
  message: string;
  attachments: TAttachment[];
  hasExternalContent?: boolean;
  allowEmptySubmit?: boolean;
  submitBehavior?: "clear" | "preserve-and-lock";
  forceSend?: boolean;
  isAgentRunning: boolean;
  canSubmit: boolean;
  /** `false` means the queue refused the message, so the composer gets it back. */
  queueMessage: (input: {
    message: string;
    attachments: TAttachment[];
  }) => boolean | void | Promise<boolean | void>;
  submitMessage: (input: { message: string; attachments: TAttachment[] }) => Promise<void>;
  clearDraft: (lifecycle: "sent" | "abandoned") => void;
  setUserInput: (text: string) => void;
  setAttachments: (attachments: TAttachment[]) => void;
  getDraftRevision: () => number;
  setSendError: (message: string | null) => void;
  setIsProcessing: (isProcessing: boolean) => void;
  onSubmitError?: (error: unknown) => void;
  failedToSendMessage?: string;
}

function managedAttachmentId(attachment: unknown): string | null {
  const value = attachment as {
    kind?: string;
    metadata?: { id?: string };
    attachment?: { screenshot?: { id?: string } };
  } | null;
  if (value?.kind === "image") return value.metadata?.id ?? null;
  if (value?.kind === "browser_element") return value.attachment?.screenshot?.id ?? null;
  return null;
}

export async function submitAgentInput<TAttachment>(
  input: AgentInputSubmitActionInput<TAttachment>,
): Promise<AgentInputSubmitResult> {
  const trimmedMessage = composerSubmissionText(input.message);
  const attachments = input.attachments;
  const shouldClearOnSubmit = input.submitBehavior !== "preserve-and-lock";

  if (!hasSubmittableContent(input, trimmedMessage) || !input.canSubmit) {
    return "noop";
  }

  const shouldQueue = input.isAgentRunning && !input.forceSend;

  // Retain local attachment files before clearing the draft so scheduled cleanup cannot
  // delete them while delivery is in flight or before a failed send restores them.
  const releaseAttachments = attachments.flatMap((attachment) => {
    const id = managedAttachmentId(attachment);
    return id ? [retainAttachmentForGarbageCollection(id)] : [];
  });

  try {
    // Clear immediately so the submitted timeline row and composer state stay in sync.
    if (shouldClearOnSubmit) {
      input.setUserInput("");
      input.setAttachments([]);
    }
    const submittedRevision = shouldClearOnSubmit ? input.getDraftRevision() : null;
    // A newer draft owns the composer once it changes; a failure must not overwrite it.
    const restore = () => {
      if (!shouldClearOnSubmit || input.getDraftRevision() !== submittedRevision) return;
      input.setUserInput(trimmedMessage);
      input.setAttachments(attachments);
    };
    input.setSendError(null);
    // Only a direct send locks the composer; queueing does not wait on the host.
    if (!shouldQueue) input.setIsProcessing(true);

    try {
      const deliver = shouldQueue ? input.queueMessage : input.submitMessage;
      if ((await deliver({ message: trimmedMessage, attachments })) === false) {
        restore();
        return "noop";
      }
      if (!shouldClearOnSubmit || input.getDraftRevision() === submittedRevision) {
        input.clearDraft("sent");
      }
      return shouldQueue ? "queued" : "submitted";
    } catch (error) {
      input.onSubmitError?.(error);
      restore();
      input.setSendError(submissionErrorMessage(error, input.failedToSendMessage));
      return "failed";
    } finally {
      // Image callers supply a generation-owned setter, so stale completion can
      // release its own operation without unlocking a newer submission.
      if (!shouldQueue) input.setIsProcessing(false);
    }
  } finally {
    for (const release of releaseAttachments) release();
  }
}

function hasSubmittableContent<T>(input: AgentInputSubmitActionInput<T>, text: string): boolean {
  return Boolean(
    text || input.attachments.length || input.hasExternalContent || input.allowEmptySubmit,
  );
}

function submissionErrorMessage(error: unknown, fallback?: string): string {
  return error instanceof Error
    ? error.message
    : (fallback ?? i18n.t("composer.errors.failedToSend"));
}
