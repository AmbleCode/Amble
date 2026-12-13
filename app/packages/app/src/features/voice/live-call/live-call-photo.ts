// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  assertLiveCallPhoto,
  base64FromBytes,
  photoFromDataUrl,
  type LiveCallPhoto,
  type LiveCallPhotoSource,
} from "./live-call-photo.shared";

export type { LiveCallPhoto, LiveCallPhotoSource } from "./live-call-photo.shared";

/**
 * Reads a picked photo into the base64 a live call sends. Web and desktop use this; the native
 * build replaces it with one that reads the file directly.
 */
export async function readLiveCallPhoto(input: LiveCallPhotoSource): Promise<LiveCallPhoto> {
  const mimeType = input.mimeType.toLowerCase();
  if (input.source.kind === "data_url") {
    const photo = photoFromDataUrl(input.source.dataUrl);
    if (!photo) throw new Error("The photo could not be read.");
    return assertLiveCallPhoto({ ...photo, mimeType: photo.mimeType || mimeType });
  }
  if (input.source.kind === "blob") {
    const bytes = new Uint8Array(await input.source.blob.arrayBuffer());
    return assertLiveCallPhoto({ image: base64FromBytes(bytes), mimeType });
  }
  const response = await fetch(input.source.uri);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return assertLiveCallPhoto({ image: base64FromBytes(bytes), mimeType });
}
