import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { CropRect } from "./screenshot-crop";

/** Crop a captured preview image to a source-pixel rect and return a JPEG data URL. */
export async function cropImageDataUrl(dataUrl: string, rect: CropRect): Promise<string> {
  const context = ImageManipulator.manipulate(dataUrl);
  let image: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
  try {
    context.crop({ originX: rect.x, originY: rect.y, width: rect.width, height: rect.height });
    image = await context.renderAsync();
    const result = await image.saveAsync({ base64: true, compress: 0.85, format: SaveFormat.JPEG });
    if (!result.base64) throw new Error("PREVIEW_CROP_FAILED");
    return `data:image/jpeg;base64,${result.base64}`;
  } finally {
    image?.release();
    context.release();
  }
}
