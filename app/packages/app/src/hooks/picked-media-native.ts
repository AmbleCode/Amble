import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import { selectedNativeFile } from "@/attachments/native/selected-file";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { MAX_IMAGE_BYTES, MAX_PREPARED_IMAGES_BYTES } from "@/attachments/image-preparation";
import { getMimeTypeFromPath } from "@/attachments/file-types";
import type { SelectedFile } from "@/attachments/selected-file";
import type { PickedMediaAsset, PickedMediaSelection } from "./picked-media-types";

const MAX_RENDITION_SIDE = 1536;
const MAX_SOURCE_PIXELS = 100 * 1024 * 1024;

/** APNG declares animation before IDAT. Unresolved headers stay original files. */
async function isStillPng(file: SelectedFile): Promise<boolean> {
  const source = await file.open?.();
  if (!source) return false;
  try {
    const bytes = await source.read(0, Math.min(source.size, 128 * 1024));
    if (
      !bytes ||
      bytes.length < 33 ||
      [137, 80, 78, 71, 13, 10, 26, 10].some((value, index) => bytes[index] !== value)
    )
      return false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let offset = 8; offset + 8 <= bytes.length; ) {
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      if (type === "acTL") return false;
      if (type === "IDAT") return true;
      offset += view.getUint32(offset) + 12;
    }
    return false;
  } catch {
    return false;
  } finally {
    await source.dispose?.();
  }
}

async function canPrepareModelImage(file: SelectedFile, mimeType: string): Promise<boolean> {
  if (["image/gif", "image/webp", "image/avif"].includes(mimeType)) return false;
  return mimeType !== "image/png" || (await isStillPng(file));
}

async function prepareRendition(asset: PickedMediaAsset, maxBytes: number): Promise<string | null> {
  const { width, height } = asset;
  // Unknown/exceptionally large sources remain usable as original file attachments.
  if (!width || !height || width < 1 || height < 1 || width * height > MAX_SOURCE_PIXELS)
    return null;
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let image:
    | Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>["renderAsync"]>>
    | undefined;
  let output: string | undefined;
  try {
    context = ImageManipulator.manipulate(asset.uri);
    const scale = Math.min(1, MAX_RENDITION_SIDE / Math.max(width, height));
    context.resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    });
    for (let attempt = 0; attempt < 4; attempt++) {
      image?.release();
      image = await context.renderAsync();
      const result = await image.saveAsync({ format: SaveFormat.PNG });
      output = result.uri;
      // The legacy getInfoAsync throws on Android (native options record without defaults).
      const rendition = new File(output);
      if (rendition.exists && rendition.size <= maxBytes) return output;
      await FileSystem.deleteAsync(output, { idempotent: true });
      output = undefined;
      context.resize({
        width: Math.max(1, Math.floor(image.width * 0.6)),
        height: Math.max(1, Math.floor(image.height * 0.6)),
      });
    }
    return null;
  } catch {
    if (output) await FileSystem.deleteAsync(output, { idempotent: true }).catch(() => {});
    // An unsupported codec must not prevent uploading the original file.
    return null;
  } finally {
    image?.release();
    context?.release();
  }
}

export async function normalizePickedMediaAssets(
  assets: readonly PickedMediaAsset[],
): Promise<PickedMediaSelection> {
  const generated: string[] = [];
  const selection: PickedMediaSelection = {
    images: [],
    files: [],
    dispose: async () => {
      await Promise.allSettled(
        generated.map((uri) => FileSystem.deleteAsync(uri, { idempotent: true })),
      );
    },
  };
  try {
    const imageCount = assets.filter(
      (asset) => asset.type !== "video" && !asset.mimeType?.startsWith("video/"),
    ).length;
    const renditionBudget = Math.min(
      MAX_IMAGE_BYTES,
      Math.floor(MAX_PREPARED_IMAGES_BYTES / Math.max(1, imageCount)),
    );
    // Avoid decoding a whole camera-roll selection concurrently on a phone.
    for (const asset of assets) {
      const fileName = asset.fileName ?? asset.uri.split("/").pop() ?? "attachment";
      const mimeType = asset.mimeType ?? getMimeTypeFromPath(fileName);
      const original = selectedNativeFile(asset.uri, fileName, mimeType);
      if ((original.byteSize ?? 0) > MAX_FILE_UPLOAD_BYTES)
        throw new Error("FILE_UPLOAD_TOO_LARGE: Files must be 1 GiB or smaller.");
      if (asset.type === "video" || mimeType.startsWith("video/")) {
        selection.files.push(original);
        continue;
      }
      if (!(await canPrepareModelImage(original, mimeType))) {
        selection.files.push(original);
        continue;
      }
      const rendition = await prepareRendition(asset, renditionBudget);
      if (rendition) {
        generated.push(rendition);
        selection.images.push({
          source: { kind: "file_uri", uri: rendition },
          mimeType: "image/png",
          fileName: fileName.replace(/\.[^./\\]+$/, "") + ".png",
        });
      }
      // A prepared photo is one image attachment; retain files only as a fallback.
      if (!rendition) selection.files.push(original);
    }
    return selection;
  } catch (error) {
    await selection.dispose?.();
    throw error;
  }
}
