// Resource safeguards for client preparation, not transfer-plan quotas.
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
// Web/desktop originals may be larger than the metadata-free model rendition.
export const MAX_IMAGE_SOURCE_BYTES = 32 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 16 * 1024 * 1024;
// A still source above the send limit is shrunk, up to what a device can safely decode.
export const MAX_IMAGE_SOURCE_PIXELS = 100 * 1024 * 1024;
export const MAX_PREPARED_IMAGES_BYTES = 12 * 1024 * 1024;
export interface PreparedImage {
  data: string;
  mimeType: string;
}
export function imagePreparationError(): Error {
  return new Error(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED: Could not prepare every image. Keep your draft and retry, or replace the image with a smaller PNG, JPEG, GIF or WebP.",
  );
}
export function checkImageDimensions(
  width: number,
  height: number,
  maxPixels = MAX_IMAGE_PIXELS,
): void {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > maxPixels
  )
    throw imagePreparationError();
}
export function checkImageOutput(data: string, maxBytes = MAX_IMAGE_BYTES): PreparedImage {
  if (!data || data.length > Math.ceil(maxBytes / 3) * 4) throw imagePreparationError();
  return { data, mimeType: "image/png" };
}
const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** GIF and animated WebP are sent unchanged: re-encoding to PNG would drop every frame but one. */
export function keepsOriginalBytes(mimeType: string, bytes: Uint8Array): boolean {
  const mime = mimeType.toLowerCase();
  if (mime === "image/gif") return true;
  // The extended header's animation flag.
  return mime === "image/webp" && ascii(bytes, 12, 16) === "VP8X" && (bytes[20]! & 0x02) !== 0;
}

function checkGifDimensions(bytes: Uint8Array, maxPixels: number): void {
  if (bytes.length < 14 || !/^GIF8[79]a/.test(ascii(bytes, 0, 6))) throw imagePreparationError();
  const view = new DataView(bytes.buffer);
  checkImageDimensions(view.getUint16(6, true), view.getUint16(8, true), maxPixels);
}

function checkWebpDimensions(bytes: Uint8Array, maxPixels: number): void {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 12) !== "WEBP")
    throw imagePreparationError();
  const view = new DataView(bytes.buffer);
  const type = ascii(bytes, 12, 16);
  if (type === "VP8X") {
    const uint24 = (at: number) => view.getUint16(at, true) + bytes[at + 2]! * 0x10000;
    // An animation is sent unchanged, so it has to fit the send limit as it is.
    const limit = bytes[20]! & 0x02 ? MAX_IMAGE_PIXELS : maxPixels;
    checkImageDimensions(uint24(24) + 1, uint24(27) + 1, limit);
  } else if (type === "VP8L") {
    const bits = view.getUint32(21, true);
    checkImageDimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1, maxPixels);
  } else if (type === "VP8 ") {
    const side = (at: number) => view.getUint16(at, true) & 0x3fff;
    checkImageDimensions(side(26), side(28), maxPixels);
  } else throw imagePreparationError();
}

function checkJpeg(bytes: Uint8Array, maxPixels: number): void {
  if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw imagePreparationError();
  checkJpegDimensions(bytes, maxPixels);
}

const FORMAT_CHECKS = new Map([
  ["image/jpeg", checkJpeg],
  ["image/jpg", checkJpeg],
  // A GIF is sent unchanged, so the send limit applies to it as it is.
  ["image/gif", (bytes: Uint8Array) => checkGifDimensions(bytes, MAX_IMAGE_PIXELS)],
  ["image/webp", checkWebpDimensions],
]);

/** Inspect the encoded container before platform decoding. Animation is never silently flattened. */
export function imageBytes(
  input: PreparedImage,
  maxBytes = MAX_IMAGE_BYTES,
  maxPixels = MAX_IMAGE_PIXELS,
): Uint8Array {
  if (
    !input.data ||
    input.data.length > Math.ceil(maxBytes / 3) * 4 ||
    input.data.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(input.data)
  )
    throw imagePreparationError();
  const decoded = atob(input.data);
  if (decoded.length > maxBytes) throw imagePreparationError();
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
  const mime = input.mimeType.toLowerCase();
  const check = FORMAT_CHECKS.get(mime);
  if (check) {
    check(bytes, maxPixels);
    return bytes;
  }
  if (
    mime !== "image/png" ||
    bytes.length < 33 ||
    [137, 80, 78, 71, 13, 10, 26, 10].some((value, index) => bytes[index] !== value)
  )
    throw imagePreparationError();
  const view = new DataView(bytes.buffer);
  checkImageDimensions(view.getUint32(16), view.getUint32(20), maxPixels);
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (length > bytes.length - offset - 12 || type === "acTL") throw imagePreparationError();
    offset += length + 12;
    if (type === "IEND") return bytes;
  }
  throw imagePreparationError();
}

function checkJpegDimensions(bytes: Uint8Array, maxPixels: number): void {
  const view = new DataView(bytes.buffer);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 255) throw imagePreparationError();
    while (bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) break;
    const length = view.getUint16(offset);
    if (length < 2 || length > bytes.length - offset) throw imagePreparationError();
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) throw imagePreparationError();
      checkImageDimensions(view.getUint16(offset + 5), view.getUint16(offset + 3), maxPixels);
      return;
    }
    offset += length;
  }
  throw imagePreparationError();
}
