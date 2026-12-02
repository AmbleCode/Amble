import type { ShareIntent } from "expo-share-intent";
import { isNewChatLinkUrl } from "./new-chat-link";

/** One shared screenshot may bring several images; keep the chooser and the draft bounded. */
export const SHARE_IN_MAX_IMAGES = 10;

/** Formats the existing image sanitizer and every provider accept. */
const ACCEPTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

export interface SharedImage {
  uri: string;
  mimeType: string;
  fileName: string | null;
}

export interface SharedImageSelection {
  images: SharedImage[];
  /** Files, text, links and images past the limit; the chooser says so instead of hiding them. */
  skippedCount: number;
}

export function extractSharedImages(
  intent: Pick<ShareIntent, "files" | "text" | "webUrl">,
): SharedImageSelection {
  const files = intent.files ?? [];
  const images: SharedImage[] = [];
  let skippedCount = 0;
  for (const file of files) {
    const mimeType = (file.mimeType ?? "").toLowerCase();
    if (!file.path || !ACCEPTED_IMAGE_TYPES.has(mimeType) || images.length >= SHARE_IN_MAX_IMAGES) {
      skippedCount += 1;
      continue;
    }
    images.push({ uri: file.path, mimeType, fileName: file.fileName || null });
  }
  if (files.length === 0 && (intent.text || intent.webUrl)) skippedCount += 1;
  return { images, skippedCount };
}

/**
 * The iOS share extension reopens the app through `<scheme>://dataUrl=<scheme>ShareKey`.
 * It is not a route, so the router must not try to match it.
 */
export function isShareInHandoffUrl(path: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\/dataUrl=[A-Za-z0-9_.-]*ShareKey/i.test(path);
}

/** A URL the share-in host reads instead of the router: the iOS hand-off or a new chat link. */
export function isShareInEntryUrl(path: string): boolean {
  return isShareInHandoffUrl(path) || isNewChatLinkUrl(path);
}
