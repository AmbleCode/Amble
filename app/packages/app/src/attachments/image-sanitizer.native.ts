import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import {
  checkImageDimensions,
  checkImageOutput,
  imageBytes,
  imagePreparationError,
  keepsOriginalBytes,
  type PreparedImage,
} from "./image-preparation";

export async function sanitizeImageForSend(input: PreparedImage): Promise<PreparedImage> {
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let image:
    | Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>["renderAsync"]>>
    | undefined;
  let outputUri: string | undefined;
  try {
    const bytes = imageBytes(input);
    if (keepsOriginalBytes(input.mimeType, bytes))
      return { data: input.data, mimeType: input.mimeType.toLowerCase() };
    context = ImageManipulator.manipulate(`data:${input.mimeType};base64,${input.data}`);
    image = await context.renderAsync();
    checkImageDimensions(image.width, image.height);
    const result = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
    outputUri = result.uri;
    return checkImageOutput(result.base64 ?? "");
  } catch {
    throw imagePreparationError();
  } finally {
    image?.release();
    context?.release();
    if (outputUri) await FileSystem.deleteAsync(outputUri, { idempotent: true });
  }
}
