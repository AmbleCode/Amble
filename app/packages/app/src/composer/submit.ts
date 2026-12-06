// Modified by Amble Contributors. See app/MODIFICATIONS.md.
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
  queueMessage: (input: {
    message: string;
    attachments: TAttachment[];
  }) => boolean | void | Promise<boolean | void>;
  submitMessage: (input: { message: string; attachments: TAttachment[] }) => Promise<void>;
  clearDraft: (lifecycle: "sent" | "abandoned") => void;
  setUserInput: (text: string) => void;
  setAttachments: (attachments: TAttachment[]) => void;
  getDraftRevision?: () => number;
  setSendError: (message: string | null) => void;
  setIsProcessing: (isProcessing: boolean) => void;
  onSubmitError?: (error: unknown) => void;
  failedToSendMessage?: string;
  preserveUntilAccepted?: boolean;
  isCurrent?: () => boolean;
  onAccepted?: () => void;
  /** Captured draft owner: consume only this accepted submission, even after navigation. */
  acceptDraft?: () => void;
}

function consumeQueuedInput<TAttachment>(input: AgentInputSubmitActionInput<TAttachment>) {
  if (input.acceptDraft) input.acceptDraft();
  else {
    input.setUserInput("");
    input.setAttachments([]);
  }
}

function finishLegacyAcceptedInput<TAttachment>(
  input: AgentInputSubmitActionInput<TAttachment>,
  clearInput: boolean,
  submittedRevision: number | null,
) {
  // A newer draft owns the composer now; the accepted older submission must not clear it.
  const currentRevision = input.getDraftRevision?.() ?? null;
  if (submittedRevision !== null && currentRevision !== submittedRevision) return;
  if (clearInput) {
    input.setUserInput("");
    input.setAttachments([]);
  }
  input.clearDraft("sent");
}

async function queueRunningSubmission<TAttachment>(
  input: AgentInputSubmitActionInput<TAttachment>,
  message: string,
  attachments: TAttachment[],
  shouldClearOnSubmit: boolean,
): Promise<AgentInputSubmitResult> {
  const queuedRevision = input.getDraftRevision?.() ?? null;
  try {
    if ((await input.queueMessage({ message, attachments })) === false) return "noop";
  } catch (error) {
    input.onSubmitError?.(error);
    input.setSendError(submissionErrorMessage(error, input.failedToSendMessage));
    return "failed";
  }
  // A newer draft owns the composer now; the queued older message must not clear it.
  const currentRevision = input.getDraftRevision?.() ?? null;
  if (shouldClearOnSubmit && (queuedRevision === null || currentRevision === queuedRevision)) {
    consumeQueuedInput(input);
  }
  return "queued";
}

export async function submitAgentInput<TAttachment>(
  input: AgentInputSubmitActionInput<TAttachment>,
): Promise<AgentInputSubmitResult> {
  const trimmedMessage = composerSubmissionText(input.message);
  const attachments = input.attachments;
  const shouldClearOnSubmit = input.submitBehavior !== "preserve-and-lock";
  const preserveUntilAccepted = input.preserveUntilAccepted !== false;
  const clearBeforeAcceptance = shouldClearOnSubmit && !preserveUntilAccepted;

  if (!hasSubmittableContent(input, trimmedMessage)) {
    return "noop";
  }

  if (!input.canSubmit) {
    return "noop";
  }

  // Only a running agent queues, and only that branch waits: a direct send starts synchronously.
  if (input.isAgentRunning && !input.forceSend) {
    return queueRunningSubmission(input, trimmedMessage, attachments, shouldClearOnSubmit);
  }

  // Clear immediately so the submitted timeline row and composer state stay in sync.
  if (clearBeforeAcceptance) {
    input.setUserInput("");
    input.setAttachments([]);
  }
  const submittedRevision = input.getDraftRevision?.() ?? null;
  input.setSendError(null);
  input.setIsProcessing(true);

  try {
    await input.submitMessage({ message: trimmedMessage, attachments });
    input.acceptDraft?.();
    if (input.isCurrent?.() === false) return "submitted";
    if (!input.acceptDraft)
      finishLegacyAcceptedInput(
        input,
        shouldClearOnSubmit && preserveUntilAccepted,
        submittedRevision,
      );
    input.onAccepted?.();
    return "submitted";
  } catch (error) {
    if (input.isCurrent?.() === false) return "failed";
    input.onSubmitError?.(error);
    if (clearBeforeAcceptance) {
      input.setUserInput(trimmedMessage);
      input.setAttachments(attachments);
    }
    input.setSendError(submissionErrorMessage(error, input.failedToSendMessage));
    return "failed";
  } finally {
    // Image callers supply a generation-owned setter, so stale completion can
    // release its own operation without unlocking a newer submission.
    input.setIsProcessing(false);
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
