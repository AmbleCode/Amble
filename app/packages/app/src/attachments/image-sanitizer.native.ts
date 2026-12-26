import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import {
  checkImageDimensions,
  checkImageOutput,
  imageBytes,
  imagePreparationError,
  keepsOriginalBytes,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SOURCE_BYTES,
  MAX_IMAGE_SOURCE_PIXELS,
  type PreparedImage,
} from "./image-preparation";

/** Long side of a source that is over the send limit as it is. */
const SHRUNK_LONG_SIDE = 2000;
/** The full-size rendition first, then the browser scrub's 0.6 step until the PNG fits. */
const MAX_RENDITION_ATTEMPTS = 6;

export async function sanitizeImageForSend(
  input: PreparedImage,
  maxBytes = MAX_IMAGE_BYTES,
): Promise<PreparedImage> {
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let image:
    | Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>["renderAsync"]>>
    | undefined;
  let outputUri: string | undefined;
  try {
    const bytes = imageBytes(input, MAX_IMAGE_SOURCE_BYTES, MAX_IMAGE_SOURCE_PIXELS);
    const maxLength = Math.ceil(maxBytes / 3) * 4;
    if (keepsOriginalBytes(input.mimeType, bytes)) {
      if (input.data.length > maxLength) throw imagePreparationError();
      return { data: input.data, mimeType: input.mimeType.toLowerCase() };
    }
    context = ImageManipulator.manipulate(`data:${input.mimeType};base64,${input.data}`);
    image = await context.renderAsync();
    checkImageDimensions(image.width, image.height, MAX_IMAGE_SOURCE_PIXELS);
    let width = image.width;
    let height = image.height;
    if (width * height > MAX_IMAGE_PIXELS) {
      const scale = SHRUNK_LONG_SIDE / Math.max(width, height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
      image.release();
      image = undefined;
      context.resize({ width, height });
      image = await context.renderAsync();
    }
    for (let attempt = 0; attempt < MAX_RENDITION_ATTEMPTS; attempt++) {
      if (attempt > 0) {
        width = Math.max(1, Math.floor(width * 0.6));
        height = Math.max(1, Math.floor(height * 0.6));
        image.release();
        image = undefined;
        context.resize({ width, height });
        image = await context.renderAsync();
      }
      const result = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
      outputUri = result.uri;
      const data = result.base64 ?? "";
      // The encoded PNG, not the pixels, is what the send limit counts.
      if (data && data.length <= maxLength) return checkImageOutput(data, maxBytes);
      await FileSystem.deleteAsync(outputUri, { idempotent: true });
      outputUri = undefined;
    }
    throw imagePreparationError();
  } catch {
    throw imagePreparationError();
  } finally {
    image?.release();
    context?.release();
    if (outputUri) await FileSystem.deleteAsync(outputUri, { idempotent: true });
  }
}
