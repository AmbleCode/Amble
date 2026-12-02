import {
  checkImageDimensions,
  checkImageOutput,
  imageBytes,
  imagePreparationError,
  keepsOriginalBytes,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_SOURCE_BYTES,
  type PreparedImage,
} from "./image-preparation";

/** Decode a bounded source and encode a model rendition without source metadata. */
export async function sanitizeImageForSend(
  input: PreparedImage,
  maxBytes = MAX_IMAGE_BYTES,
): Promise<PreparedImage> {
  let bitmap: ImageBitmap | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_IMAGE_BYTES)
      throw imagePreparationError();
    const bytes = imageBytes(input, MAX_IMAGE_SOURCE_BYTES);
    if (keepsOriginalBytes(input.mimeType, bytes)) {
      if (input.data.length > Math.ceil(maxBytes / 3) * 4) throw imagePreparationError();
      return { data: input.data, mimeType: input.mimeType.toLowerCase() };
    }
    bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), {
      imageOrientation: "from-image",
    });
    checkImageDimensions(bitmap.width, bitmap.height);
    canvas = document.createElement("canvas");
    const scale = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw imagePreparationError();
    for (let attempt = 0; attempt < 6; attempt++) {
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL("image/png");
      if (!encoded.startsWith("data:image/png;base64,")) throw imagePreparationError();
      const data = encoded.slice("data:image/png;base64,".length);
      if (data.length <= Math.ceil(maxBytes / 3) * 4) return checkImageOutput(data, maxBytes);
      canvas.width = Math.max(1, Math.floor(canvas.width * 0.6));
      canvas.height = Math.max(1, Math.floor(canvas.height * 0.6));
    }
    throw imagePreparationError();
  } catch {
    throw imagePreparationError();
  } finally {
    bitmap?.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
