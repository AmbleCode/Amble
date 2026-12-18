import { create } from "zustand";
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import type { AttachmentMetadata, ComposerAttachment } from "@/attachments/types";

/** Enough for any realistic queue; older entries give their files back to cleanup. */
export const MAX_REMEMBERED_MESSAGES = 50;

interface QueuedImagesState {
  images: ReadonlyMap<string, readonly AttachmentMetadata[]>;
}

export const useQueuedImages = create<QueuedImagesState>(() => ({ images: new Map() }));

const releases = new Map<string, Array<() => void>>();

export function imagesOf(attachments: readonly ComposerAttachment[]): AttachmentMetadata[] {
  return attachments.flatMap((attachment) =>
    attachment.kind === "image" ? [attachment.metadata] : [],
  );
}

/**
 * The host's queue lists attachments but has no image bytes to show. The device that queued a
 * message still has them, so it remembers which belong to which row.
 */
export function rememberQueuedImages(
  messageId: string,
  attachments: readonly ComposerAttachment[],
): void {
  const found = imagesOf(attachments);
  if (found.length === 0 || releases.has(messageId)) return;
  releases.set(
    messageId,
    found.map((image) => retainAttachmentForGarbageCollection(image.id)),
  );
  const images = new Map(useQueuedImages.getState().images);
  images.set(messageId, found);
  for (const oldest of images.keys()) {
    if (images.size <= MAX_REMEMBERED_MESSAGES) break;
    images.delete(oldest);
    for (const release of releases.get(oldest) ?? []) release();
    releases.delete(oldest);
  }
  useQueuedImages.setState({ images });
}
