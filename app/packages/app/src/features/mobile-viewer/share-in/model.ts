import type { ShareIntent } from "expo-share-intent";
import { isNewChatLinkUrl } from "./new-chat-link";

/** One shared screenshot may bring several images; keep the chooser and the draft bounded. */
export const SHARE_IN_MAX_IMAGES = 10;
/** Shared documents (PDFs, text, archives, audio, video and other files) keep the same bound. */
export const SHARE_IN_MAX_DOCUMENTS = 10;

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

export interface SharedDocument {
  uri: string;
  mimeType: string;
  fileName: string | null;
}

export interface SharedImageSelection {
  images: SharedImage[];
  /** Files, text, links and images past the limit; the chooser says so instead of hiding them. */
  skippedCount: number;
}

export interface SharedSelection {
  images: SharedImage[];
  documents: SharedDocument[];
  /** Shared text, a link, or both; null when the share carried none. */
  text: string | null;
  skippedCount: number;
}

/** Text and links shared into Amble, without losing a URL that rides beside a title. */
function sharedText(intent: Pick<ShareIntent, "text" | "webUrl">): string | null {
  const text = typeof intent.text === "string" && intent.text.trim() ? intent.text.trim() : null;
  const url =
    typeof intent.webUrl === "string" && intent.webUrl.trim() ? intent.webUrl.trim() : null;
  if (!url) return text;
  if (!text) return url;
  if (text.includes(url)) return text;
  return `${text}\n${url}`;
}

export function extractSharedContent(
  intent: Pick<ShareIntent, "files" | "text" | "webUrl">,
): SharedSelection {
  const files = intent.files ?? [];
  const images: SharedImage[] = [];
  const documents: SharedDocument[] = [];
  let skippedCount = 0;
  for (const file of files) {
    if (!file.path) {
      skippedCount += 1;
      continue;
    }
    const mimeType = (file.mimeType ?? "").toLowerCase();
    if (ACCEPTED_IMAGE_TYPES.has(mimeType)) {
      if (images.length >= SHARE_IN_MAX_IMAGES) {
        skippedCount += 1;
        continue;
      }
      images.push({ uri: file.path, mimeType, fileName: file.fileName || null });
    } else {
      if (documents.length >= SHARE_IN_MAX_DOCUMENTS) {
        skippedCount += 1;
        continue;
      }
      documents.push({
        uri: file.path,
        mimeType: file.mimeType || "application/octet-stream",
        fileName: file.fileName || null,
      });
    }
  }
  return { images, documents, text: sharedText(intent), skippedCount };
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
