import { ApplePreviewError } from "./errors.js";
export interface AppleImage {
  kind: "image";
  bytes: Uint8Array;
  mime: "image/png" | "image/jpeg";
  width: number;
  height: number;
  fidelity: "thumbnail";
}
interface Dimensions {
  width: number;
  height: number;
}
function pngSignature(bytes: Uint8Array) {
  return (
    bytes.length >= 24 &&
    bytes[0] === 137 &&
    new TextDecoder().decode(bytes.subarray(1, 8)) === "PNG\r\n\x1a\n"
  );
}
function pngComplete(bytes: Uint8Array, view: DataView) {
  let offset = 8,
    chunks = 0;
  while (offset + 12 <= bytes.length) {
    if (++chunks > 2000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const length = view.getUint32(offset),
      type = view.getUint32(offset + 4);
    if (length > bytes.length - offset - 12) return false;
    if (type === 0x6163544c) throw new ApplePreviewError("APPLE_UNSUPPORTED");
    offset += length + 12;
    if (type === 0x49454e44) return length === 0 && offset === bytes.length;
  }
  return false;
}
function pngDimensions(bytes: Uint8Array): Dimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 || !pngComplete(bytes, view))
    return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
function jpegDimensions(bytes: Uint8Array): Dimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset++] !== 255) return null;
    while (bytes[offset] === 255) offset++;
    if (offset + 3 > bytes.length) return null;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) break;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) return null;
    if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8)
      return { height: view.getUint16(offset + 3), width: view.getUint16(offset + 5) };
    offset += length;
  }
  return null;
}
export function readAppleImage(bytes: Uint8Array): AppleImage | null {
  let dimensions: Dimensions | null, mime: AppleImage["mime"];
  if (pngSignature(bytes)) {
    dimensions = pngDimensions(bytes);
    mime = "image/png";
  } else if (bytes[0] === 255 && bytes[1] === 216) {
    dimensions = jpegDimensions(bytes);
    mime = "image/jpeg";
  } else return null;
  if (!dimensions?.width || !dimensions.height) return null;
  if (
    dimensions.width > 12000 ||
    dimensions.height > 12000 ||
    dimensions.width * dimensions.height > 16_000_000
  )
    throw new ApplePreviewError("APPLE_TOO_LARGE");
  return { kind: "image", bytes, mime, ...dimensions, fidelity: "thumbnail" };
}
