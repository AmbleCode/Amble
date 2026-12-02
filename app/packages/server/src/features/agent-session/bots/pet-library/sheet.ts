import { createHash } from "node:crypto";

/** The sheet layouts Amble draws: 8 columns by 9 rows or 9 by 8 of 192 x 208 frames, with slack. */
const SLACK = 6;
const GRIDS = [
  { width: 8 * 192, height: 9 * 208 },
  { width: 9 * 192, height: 8 * 208 },
];

export type SheetMime = "image/png" | "image/webp";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Pixel size read from the image header itself, or null when the bytes are not that format. */
export function readSheetSize(
  bytes: Buffer,
  mime: SheetMime,
): { width: number; height: number } | null {
  if (mime === "image/png") {
    if (bytes.length < 33 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
    if (bytes.toString("latin1", 12, 16) !== "IHDR") return null;
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (
    bytes.length < 30 ||
    bytes.toString("latin1", 0, 4) !== "RIFF" ||
    bytes.toString("latin1", 8, 12) !== "WEBP"
  )
    return null;
  const chunk = bytes.toString("latin1", 12, 16);
  if (chunk === "VP8X")
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ")
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  return null;
}

export function isSheetGrid(width: number, height: number): boolean {
  return GRIDS.some(
    (grid) => Math.abs(width - grid.width) <= SLACK && Math.abs(height - grid.height) <= SLACK,
  );
}

export function sheetRevision(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Strict base64: no whitespace, no data-URL prefix, canonical padding. */
export function decodeBase64(data: string): Buffer | null {
  if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  const bytes = Buffer.from(data, "base64");
  return bytes.toString("base64") === data ? bytes : null;
}
