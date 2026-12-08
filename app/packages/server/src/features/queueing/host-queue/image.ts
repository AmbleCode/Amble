import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { readUploadedImageFile } from "../../../server/file-upload/index.js";

/** Prepared images are far smaller; anything larger is not worth sending as a preview. */
export const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;

/**
 * One image of a waiting message, for a device that did not queue it. The path comes from the
 * host's own queue record and is read only from inside the uploads folder.
 */
export async function readQueuedImage(input: {
  paseoHome: string;
  items: readonly { id: string; attachments?: readonly AgentAttachment[] }[];
  messageId: string;
  imageIndex: number;
}): Promise<{ data: string; mimeType: string } | null> {
  const item = input.items.find((entry) => entry.id === input.messageId);
  const images = (item?.attachments ?? []).flatMap((attachment) =>
    attachment.type === "uploaded_file" && attachment.role === "image" ? [attachment] : [],
  );
  const image = images[input.imageIndex];
  if (!image || !image.mimeType.startsWith("image/")) return null;
  const file = await readUploadedImageFile({
    paseoHome: input.paseoHome,
    uploadedImage: image,
  });
  if (file.size > MAX_PREVIEW_BYTES) return null;
  return { data: file.bytes.toString("base64"), mimeType: image.mimeType };
}
