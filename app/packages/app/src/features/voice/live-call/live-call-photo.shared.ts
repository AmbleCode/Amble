// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PickedImageAttachmentInput } from "@/hooks/image-attachment-picker";
import { LIVE_CALL_IMAGE_MAX_BYTES } from "@getpaseo/protocol/live-voice";

export interface LiveCallPhoto {
  image: string;
  mimeType: string;
}

export type LiveCallPhotoSource = PickedImageAttachmentInput;

export function base64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function photoFromDataUrl(dataUrl: string): LiveCallPhoto | null {
  const match = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), image: match[2] };
}

export function assertLiveCallPhoto(photo: LiveCallPhoto): LiveCallPhoto {
  const bytes = Math.floor((photo.image.length * 3) / 4);
  if (bytes === 0) throw new Error("The photo was empty.");
  if (bytes > LIVE_CALL_IMAGE_MAX_BYTES) throw new Error("The photo is too large to show a call.");
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(photo.mimeType)) {
    throw new Error("A call takes a JPEG, PNG or WebP photo.");
  }
  return photo;
}
