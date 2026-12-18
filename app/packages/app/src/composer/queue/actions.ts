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
}): Promise<void> {
  await input.model.promote(
    input.messageId,
    input.sendBehavior === "interrupt" ? "interrupt" : "steer",
  );
}
