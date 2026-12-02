import { toByteArray } from "base64-js";

export interface UploadedHostIcon {
  type: "uploaded";
  dataUrl: string;
}

export const MAX_ICON_PNG_BYTES = 300 * 1024;
export const ICON_PNG_PREFIX = "data:image/png;base64,";
export const MAX_ICON_DATA_URL_LENGTH =
  ICON_PNG_PREFIX.length + 4 * Math.ceil(MAX_ICON_PNG_BYTES / 3);
export const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export function pngCrc(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function matchingDimensions(
  actualWidth: number,
  actualHeight: number,
  width?: number,
  height?: number,
): boolean {
  if (actualWidth < 1 || actualWidth > 256 || actualHeight < 1 || actualHeight > 256) return false;
  return (
    (width === undefined || width === actualWidth) &&
    (height === undefined || height === actualHeight)
  );
}

/** Bounded raster data only: saved icons cannot reference files, URLs or SVG. */
export function isIconPng(bytes: Uint8Array, width?: number, height?: number): boolean {
  if (bytes.length < 57 || bytes.length > MAX_ICON_PNG_BYTES) return false;
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return false;
  const actualWidth = view.getUint32(16);
  const actualHeight = view.getUint32(20);
  if (!matchingDimensions(actualWidth, actualHeight, width, height)) return false;
  let offset = 8;
  let hasPixels = false;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return false;
    const kind = view.getUint32(offset + 4);
    if (pngCrc(bytes.subarray(offset + 4, end - 4)) !== view.getUint32(end - 4)) return false;
    if (kind === 0x49444154) hasPixels = true;
    if (kind === 0x49454e44) return length === 0 && end === bytes.length && hasPixels;
    offset = end;
  }
  return false;
}

export function isUploadedIconDataUrl(value: string): boolean {
  if (
    value.length > MAX_ICON_DATA_URL_LENGTH ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return false;
  try {
    return isIconPng(toByteArray(value.slice(ICON_PNG_PREFIX.length)));
  } catch {
    return false;
  }
}
