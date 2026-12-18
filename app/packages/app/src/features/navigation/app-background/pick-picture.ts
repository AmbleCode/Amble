import * as ImagePicker from "expo-image-picker";
import type { PicturePick } from "./background";
import { fitWithin, pictureAreas } from "./rules";

const LONG_SIDE = 1600;

type Picked = Pick<PicturePick, "uri" | "name" | "width" | "height" | "bright" | "dark">;

function bitmapOf(context: CanvasRenderingContext2D, width: number, height: number) {
  const rgba = context.getImageData(0, 0, width, height).data;
  const bgra = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255;
    bgra[i] = rgba[i + 2] * alpha;
    bgra[i + 1] = rgba[i + 1] * alpha;
    bgra[i + 2] = rgba[i] * alpha;
    bgra[i + 3] = rgba[i + 3];
  }
  return bgra;
}

/** Asks for a picture and returns its downscaled copy, or null when cancelled. */
export async function pickBackgroundPicture(): Promise<Picked | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  const bitmap = await createImageBitmap(blob);
  try {
    const size = fitWithin(bitmap.width, bitmap.height, LONG_SIDE);
    const canvas = document.createElement("canvas");
    Object.assign(canvas, size);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    return {
      uri: canvas.toDataURL("image/jpeg", 0.72),
      name: asset.fileName ?? asset.file?.name ?? "",
      width: bitmap.width,
      height: bitmap.height,
      ...pictureAreas(bitmapOf(context, size.width, size.height), size.width, size.height),
    };
  } finally {
    bitmap.close();
  }
}
