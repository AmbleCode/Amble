import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { encodeAttachmentsForSend } from "@/attachments/service";
import type { ComposerAttachment } from "@/attachments/types";
import { resolveComposerAttachmentSubmitFormat, splitComposerAttachmentsForSubmit } from "./submit";

export interface QueuedAttachmentStagePayload {
  images: Array<{ data: string; mimeType: string }>;
  attachments: AgentAttachment[];
}

/**
 * Serialize a queued item's attachments exactly as a send would, without sending.
 * Returns null when an encoded image could not be produced, so the caller leaves the
 * item waiting for its originating client instead of staging a partial payload.
 */
export async function prepareQueuedAttachmentStage(input: {
  attachments: ComposerAttachment[];
  supportsForgeAttachments: boolean;
  includeImages: boolean;
}): Promise<QueuedAttachmentStagePayload | null> {
  const { images, attachments } = splitComposerAttachmentsForSubmit(input.attachments, {
    format: resolveComposerAttachmentSubmitFormat({
      supportsForgeAttachments: input.supportsForgeAttachments,
    }),
  });
  // A host that cannot stage images must not stage a partial payload: the whole item
  // waits for its originating client instead of sending without the image.
  if (images.length > 0 && !input.includeImages) return null;
  // The shared queue carries images inline, so they take the same preparation as a send.
  const encoded = images.length > 0 ? await encodeAttachmentsForSend(images) : undefined;
  if (images.length > 0 && !encoded) return null;
  return { images: encoded ?? [], attachments };
}
