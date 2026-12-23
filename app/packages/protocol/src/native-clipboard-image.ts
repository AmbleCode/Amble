/**
 * Clipboard images for remote desktop (PNG only). Everything here is pure and structural: a PNG is accepted
 * only after its signature, header, every chunk length and checksum, and its end marker check out, and its
 * pixel count is under a fixed ceiling. Nothing here decodes pixels, so a small hostile file cannot make a
 * receiver allocate a large buffer before the limits are enforced.
 */
export const NATIVE_CLIPBOARD_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const NATIVE_CLIPBOARD_IMAGE_MAX_SIDE = 16_384;
export const NATIVE_CLIPBOARD_IMAGE_MAX_PIXELS = 20_000_000;
/** Base64 text for the byte ceiling, so a schema can bound the string before decoding it. */
export const NATIVE_CLIPBOARD_IMAGE_MAX_BASE64 =
  Math.ceil(NATIVE_CLIPBOARD_IMAGE_MAX_BYTES / 3) * 4;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Allowed bit depths per colour type, from the PNG specification. */
const DEPTHS: Record<number, readonly number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

let crcTable: Uint32Array | undefined;
function crc32(bytes: Uint8Array, start: number, end: number): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = crcTable[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u32(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0
  );
}

export interface NativeClipboardPngInfo {
  width: number;
  height: number;
}

/** Null unless these bytes are a structurally complete PNG within the byte, side and pixel ceilings. */
export function inspectNativeClipboardPng(bytes: Uint8Array): NativeClipboardPngInfo | null {
  if (bytes.length < 45 || bytes.length > NATIVE_CLIPBOARD_IMAGE_MAX_BYTES) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  let at = 8;
  let info: NativeClipboardPngInfo | null = null;
  let sawData = false;
  let sawEnd = false;
  let first = true;
  while (at + 12 <= bytes.length) {
    const length = u32(bytes, at);
    const dataStart = at + 8;
    const crcAt = dataStart + length;
    if (length > 0x7fffffff || crcAt + 4 > bytes.length) return null;
    const type = String.fromCharCode(
      bytes[at + 4]!,
      bytes[at + 5]!,
      bytes[at + 6]!,
      bytes[at + 7]!,
    );
    if (!/^[A-Za-z]{4}$/.test(type)) return null;
    if (crc32(bytes, at + 4, crcAt) !== u32(bytes, crcAt)) return null;
    if (first) {
      if (type !== "IHDR" || length !== 13) return null;
      const width = u32(bytes, dataStart);
      const height = u32(bytes, dataStart + 4);
      const depth = bytes[dataStart + 8]!;
      const colour = bytes[dataStart + 9]!;
      const interlace = bytes[dataStart + 12]!;
      if (
        width < 1 ||
        height < 1 ||
        width > NATIVE_CLIPBOARD_IMAGE_MAX_SIDE ||
        height > NATIVE_CLIPBOARD_IMAGE_MAX_SIDE ||
        width * height > NATIVE_CLIPBOARD_IMAGE_MAX_PIXELS ||
        !DEPTHS[colour]?.includes(depth) ||
        bytes[dataStart + 10] !== 0 ||
        bytes[dataStart + 11] !== 0 ||
        interlace > 1
      )
        return null;
      info = { width, height };
      first = false;
    } else if (type === "IHDR") return null;
    else if (type === "IDAT") sawData = true;
    else if (type === "IEND") {
      if (length !== 0 || !sawData || crcAt + 4 !== bytes.length) return null;
      sawEnd = true;
      break;
    }
    at = crcAt + 4;
  }
  return sawEnd ? info : null;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
let b64Lookup: Int16Array | undefined;

/** Strict standard base64 (padded, no whitespace). Null on any malformed or oversized input. */
export function decodeNativeClipboardBase64(text: string): Uint8Array | null {
  if (
    typeof text !== "string" ||
    text.length === 0 ||
    text.length > NATIVE_CLIPBOARD_IMAGE_MAX_BASE64 ||
    text.length % 4 !== 0
  )
    return null;
  if (!b64Lookup) {
    b64Lookup = new Int16Array(128).fill(-1);
    for (let i = 0; i < B64.length; i++) b64Lookup[B64.charCodeAt(i)] = i;
  }
  const pad = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    let acc = 0;
    for (let j = 0; j < 4; j++) {
      const code = text.charCodeAt(i + j);
      const isPad = code === 61 && i + j >= text.length - pad;
      const v = isPad ? 0 : code < 128 ? b64Lookup[code]! : -1;
      if (v < 0) return null;
      acc = (acc << 6) | v;
    }
    if (o < out.length) out[o++] = (acc >> 16) & 0xff;
    if (o < out.length) out[o++] = (acc >> 8) & 0xff;
    if (o < out.length) out[o++] = acc & 0xff;
  }
  return out;
}

export function encodeNativeClipboardBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    out += b === undefined ? "=" : B64[(n >> 6) & 63]!;
    out += c === undefined ? "=" : B64[n & 63]!;
  }
  return out;
}

/** True only for base64 text that decodes to a PNG inside every ceiling. */
export function isValidNativeClipboardPng(base64: unknown): base64 is string {
  if (typeof base64 !== "string") return false;
  const bytes = decodeNativeClipboardBase64(base64);
  return bytes !== null && inspectNativeClipboardPng(bytes) !== null;
}
