import { nativeImage } from "electron";
import { SCREEN_ASK_MAX_IMAGE_BASE64 } from "@getpaseo/protocol/screen-ask";
import type { Images } from "./controller.js";
import type { Bitmap } from "./redact.js";

const MAX_EDGE = 2_000;

function toImage(bitmap: Bitmap) {
  return nativeImage.createFromBitmap(bitmap.data, {
    width: bitmap.width,
    height: bitmap.height,
  });
}

function fromImage(image: Electron.NativeImage): Bitmap {
  if (image.isEmpty()) throw new Error("SCREEN_ASK_CAPTURE_FAILED");
  return { ...image.getSize(), data: image.toBitmap() };
}

export const electronImages: Images = {
  decode: (png) => fromImage(nativeImage.createFromBuffer(png)),
  fit(bitmap) {
    const scale = MAX_EDGE / Math.max(bitmap.width, bitmap.height);
    if (scale >= 1) return bitmap;
    const resized = fromImage(
      toImage(bitmap).resize({
        width: Math.round(bitmap.width * scale),
        height: Math.round(bitmap.height * scale),
        quality: "best",
      }),
    );
    bitmap.data.fill(0);
    return resized;
  },
  dataUrl: (bitmap) => toImage(bitmap).toDataURL(),
  encode(bitmap) {
    const png = toImage(bitmap).toPNG().toString("base64");
    if (png.length <= SCREEN_ASK_MAX_IMAGE_BASE64) return { mimeType: "image/png", data: png };
    return { mimeType: "image/jpeg", data: toImage(bitmap).toJPEG(85).toString("base64") };
  },
};
