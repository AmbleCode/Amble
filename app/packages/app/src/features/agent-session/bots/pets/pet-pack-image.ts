// Browser side of the pet packer: decode an image to pixels and encode the atlas back to a PNG.
// The packing itself is pure and lives in pet-pack.ts.
import { checkSheetDimensions, type SheetProblem } from "./custom-pets";
import { PackError, packSheet, type PackOptions, type Pixels } from "./pet-pack";

const MAX_DRAWN_SHEET_BYTES = 20 * 1024 * 1024;
const DRAWN_TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);

async function decode(blob: Blob): Promise<Pixels | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return { width: image.width, height: image.height, data: image.data };
  } catch {
    return null;
  }
}

async function encodePng(pixels: Pixels): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.putImageData(
    new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height),
    0,
    0,
  );
  return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export type PackResult = { ok: true; file: File } | { ok: false; problem: SheetProblem };

/** Runs a sheet image through the pet packer and returns the atlas as a PNG file. */
export async function packSheetFile(
  source: Blob,
  name: string,
  options?: PackOptions,
): Promise<PackResult> {
  const pixels = await decode(source);
  if (!pixels) return { ok: false, problem: "unreadable" };
  try {
    const atlas = await encodePng(packSheet(pixels, options));
    if (!atlas) return { ok: false, problem: "unreadable" };
    return { ok: true, file: new File([atlas], `${name}.png`, { type: "image/png" }) };
  } catch (error) {
    return { ok: false, problem: error instanceof PackError ? "grid" : "unreadable" };
  }
}

/**
 * The file to import. A sheet that is already laid out as an atlas is used as it is; any other
 * picture (a sheet an agent drew) is packed into one first.
 */
export async function prepareSheetFile(file: File, name: string): Promise<PackResult> {
  if (!DRAWN_TYPES.has(file.type)) return { ok: false, problem: "type" };
  if (file.size <= 0 || file.size > MAX_DRAWN_SHEET_BYTES)
    return { ok: false, problem: "too-large" };
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return { ok: false, problem: "unreadable" };
  const { width, height } = bitmap;
  bitmap.close();
  if (
    file.type !== "image/jpeg" &&
    file.size <= 4 * 1024 * 1024 &&
    checkSheetDimensions(width, height) === null
  ) {
    return { ok: true, file };
  }
  return packSheetFile(file, name);
}
