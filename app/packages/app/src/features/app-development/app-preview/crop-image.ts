import type { CropRect } from "./screenshot-crop";

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("PREVIEW_CROP_FAILED")));
    image.src = dataUrl;
  });
}

/** Crop a captured preview image to a source-pixel rect and return a JPEG data URL. */
export async function cropImageDataUrl(dataUrl: string, rect: CropRect): Promise<string> {
  const image = await loadImage(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = rect.width;
  canvas.height = rect.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("PREVIEW_CROP_FAILED");
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}
