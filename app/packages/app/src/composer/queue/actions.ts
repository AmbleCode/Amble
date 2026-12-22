// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { AgentQueueModel } from "@/agent-queue";
import type { AttachmentMetadata, UserComposerAttachment } from "@/attachments/types";
import type { SendBehavior } from "@/composer/input/state";
import { toStagedProviderSwitch, type StagedProviderSwitch } from "@/composer/provider-switch";

export interface RestoredQueuedMessage {
  text: string;
  attachments: UserComposerAttachment[];
  /** The switch the message was queued with, to stage again. */
  providerSwitch: StagedProviderSwitch | null;
}

interface WithdrawInput {
  model: Pick<AgentQueueModel, "withdraw">;
  messageId: string;
  /** The message left the queue before the host got the request. */
  alreadySending: () => void;
}

/**
 * The queue keeps an image as an uploaded file. The device that queued it still has the picture,
 * so it comes back as an image in the composer. Elsewhere it stays the host's file.
 */
function restoreAttachments(
  queued: readonly AgentAttachment[],
  localImages: readonly AttachmentMetadata[],
): UserComposerAttachment[] {
  const isImage = (attachment: AgentAttachment) =>
    attachment.type === "uploaded_file" && attachment.role === "image";
  const complete = queued.filter(isImage).length === localImages.length;
  let next = 0;
  return queued.map((attachment) =>
    complete && isImage(attachment)
      ? { kind: "image", metadata: localImages[next++]! }
      : { kind: "agent_attachment", attachment },
  );
}

/** Moves a queued message back into the composer. Only the host can say it is still queued. */
export async function editQueuedMessage(
  input: WithdrawInput & {
    restore: (message: RestoredQueuedMessage) => void;
    /** The images this device queued with the message, in order. */
    localImages?: readonly AttachmentMetadata[] | undefined;
  },
): Promise<void> {
  const result = await input.model.withdraw(input.messageId);
  if (!result) return;
  if (!result.withdrawn) {
    input.alreadySending();
    return;
  }
  input.restore({
    text: result.item.text,
    attachments: restoreAttachments(result.item.attachments ?? [], input.localImages ?? []),
    providerSwitch: result.item.providerSwitch
      ? toStagedProviderSwitch(result.item.providerSwitch)
      : null,
  });
}

export async function cancelQueuedMessage(input: WithdrawInput): Promise<void> {
  const result = await input.model.withdraw(input.messageId, { optimistic: true });
  if (result && !result.withdrawn) input.alreadySending();
}

export async function sendQueuedMessageNow(input: {
  model: Pick<AgentQueueModel, "promote">;
  messageId: string;
  sendBehavior: SendBehavior;
  /** Subscribes to newly delivered live queue IDs so scroll pins on the exact commit they land. */
  subscribeDelivered?: (onDelivered: () => void) => () => void;
  onMessageSent?: () => void;
}): Promise<void> {
  let notifiedSent = false;
  const notifySent = () => {
    if (notifiedSent) return;
    notifiedSent = true;
    input.onMessageSent?.();
  };
  const unsubscribe =
    input.onMessageSent && input.subscribeDelivered ? input.subscribeDelivered(notifySent) : null;
  try {
    const result = await input.model.promote(
      input.messageId,
      input.sendBehavior === "interrupt" ? "interrupt" : "steer",
    );
    if (!result?.promoted) return;
    // COMPAT(agentQueuePromoteDispatchedIds): added in v0.20.2, remove after 2027-06-01.
    // Hosts that return `dispatchedIds` report exact admission: empty means stopped/failed before
    // admission, so do not jump the scroll position; older hosts omit the field.
    if (result.dispatchedIds !== undefined && result.dispatchedIds.length === 0) return;
    notifySent();
  } finally {
    unsubscribe?.();
  }
}
