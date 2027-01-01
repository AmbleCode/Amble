import { invalidImage } from "./errors.js";

// Bounds for the shared queue's stored pictures. Prompts sent to an agent are not checked here.
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 16 * 1024 * 1024;
export const MAX_IMAGES_BYTES = 12 * 1024 * 1024;
export const MAX_IMAGE_WIRE_BYTES = 32 * 1024 * 1024;

export interface InputImage {
  data: string;
  mimeType: string;
}
export interface PreflightImage {
  bytes: Buffer;
  width: number;
  height: number;
}

const FILE_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
]);

/** The staged file extension for an admitted type. The native staging helpers accept exactly these. */
export function imageFileExtension(mimeType: string): string {
  return FILE_EXTENSIONS.get(mimeType) ?? invalidImage();
}

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});

export function pngCrc(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255]! ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function dimensions(width: number, height: number): { width: number; height: number } {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > MAX_IMAGE_PIXELS
  )
    invalidImage();
  return { width, height };
}

function pngChunk(bytes: Buffer, offset: number): { type: string; length: number; end: number } {
  if (offset + 12 > bytes.length) invalidImage();
  const length = bytes.readUInt32BE(offset);
  const end = offset + length + 12;
  if (end > bytes.length) invalidImage();
  const type = bytes.toString("ascii", offset + 4, offset + 8);
  if (
    !/^[A-Za-z]{4}$/.test(type) ||
    bytes.subarray(offset + 4, offset + 8).some((value) => value > 127) ||
    ["acTL", "fcTL", "fdAT"].includes(type) ||
    bytes.readUInt32BE(end - 4) !== pngCrc(bytes.subarray(offset + 4, end - 4))
  )
    invalidImage();
  return { type, length, end };
}

function pngDimensions(bytes: Buffer): { width: number; height: number } {
  const header = pngChunk(bytes, 8);
  if (header.type !== "IHDR" || header.length !== 13) invalidImage();
  const size = dimensions(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
  let offset = header.end;
  let sawData = false;
  let afterData = false;
  let sawPalette = false;
  while (offset + 12 <= bytes.length) {
    const { type, length, end } = pngChunk(bytes, offset);
    if (type === "IHDR") invalidImage();
    if (type === "IDAT") {
      if (afterData) invalidImage();
      sawData = true;
    } else if (type === "IEND") {
      if (!sawData || length !== 0 || end !== bytes.length) invalidImage();
      return size;
    } else {
      if (sawData) afterData = true;
      if (type === "PLTE") {
        if (sawPalette || sawData || length === 0 || length > 768 || length % 3 !== 0)
          invalidImage();
        sawPalette = true;
      } else if (type[0] === type[0]!.toUpperCase()) invalidImage();
    }
    offset = end;
  }
  return invalidImage();
}

function afterJpegScan(bytes: Buffer, start: number): number {
  let offset = start;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    let next = offset + 1;
    while (bytes[next] === 0xff) next++;
    const value = bytes[next];
    if (value === 0 || (value !== undefined && value >= 0xd0 && value <= 0xd7)) {
      offset = next + 1;
      continue;
    }
    break;
  }
  return offset;
}

function jpegMarker(bytes: Buffer, start: number): { marker: number; offset: number } {
  let offset = start;
  if (bytes[offset++] !== 0xff) invalidImage();
  while (bytes[offset] === 0xff) offset++;
  const marker = bytes[offset++];
  if (marker === undefined || marker === 0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7))
    invalidImage();
  return { marker, offset };
}

function jpegDimensions(bytes: Buffer): { width: number; height: number } {
  let offset = 2;
  let size: { width: number; height: number } | undefined;
  let sawScan = false;
  while (offset < bytes.length) {
    const next = jpegMarker(bytes, offset);
    const marker = next.marker;
    offset = next.offset;
    if (marker === 0xd9) {
      if (!size || !sawScan || offset !== bytes.length) invalidImage();
      return size;
    }
    if (marker === 1) continue;
    if (offset + 2 > bytes.length) invalidImage();
    const length = bytes.readUInt16BE(offset);
    const end = offset + length;
    if (length < 2 || end > bytes.length) invalidImage();
    if (
      [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
        marker,
      )
    ) {
      if (size || length < 8) invalidImage();
      size = dimensions(bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3));
    }
    offset = end;
    if (marker !== 0xda) continue;
    if (!size) invalidImage();
    sawScan = true;
    // Walk entropy without decoding. Stuffed bytes and restart markers belong to
    // this scan; the first other marker returns to the bounded container parser.
    offset = afterJpegScan(bytes, offset);
  }
  return invalidImage();
}

/** Walk a GIF data sub-block chain; returns the offset after its zero terminator. */
function afterGifSubBlocks(bytes: Buffer, start: number): number {
  let offset = start;
  while (offset < bytes.length) {
    const length = bytes[offset]!;
    offset += length + 1;
    if (length === 0) return offset;
  }
  return invalidImage();
}

function gifColorTableBytes(flags: number): number {
  return flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0;
}

/** Still or animated. Every frame fits the screen and the trailer ends the file. */
function gifDimensions(bytes: Buffer): { width: number; height: number } {
  if (bytes.length < 14) invalidImage();
  const size = dimensions(bytes.readUInt16LE(6), bytes.readUInt16LE(8));
  let offset = 13 + gifColorTableBytes(bytes[10]!);
  let sawFrame = false;
  while (offset < bytes.length) {
    const introducer = bytes[offset];
    if (introducer === 0x3b) {
      if (!sawFrame || offset + 1 !== bytes.length) invalidImage();
      return size;
    }
    if (introducer === 0x21) offset = afterGifSubBlocks(bytes, offset + 2);
    else if (introducer === 0x2c && offset + 10 <= bytes.length) {
      const width = bytes.readUInt16LE(offset + 5);
      const height = bytes.readUInt16LE(offset + 7);
      if (
        width < 1 ||
        height < 1 ||
        bytes.readUInt16LE(offset + 1) + width > size.width ||
        bytes.readUInt16LE(offset + 3) + height > size.height
      )
        invalidImage();
      // The LZW minimum code size byte precedes the frame's sub-blocks.
      offset = afterGifSubBlocks(bytes, offset + 11 + gifColorTableBytes(bytes[offset + 9]!));
      sawFrame = true;
    } else invalidImage();
  }
  return invalidImage();
}

function webpBitstreamDimensions(type: string, data: Buffer): { width: number; height: number } {
  if (type === "VP8L") {
    if (data.length < 5 || data[0] !== 0x2f) invalidImage();
    const bits = data.readUInt32LE(1);
    return dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  if (data.length < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) invalidImage();
  return dimensions(data.readUInt16LE(6) & 0x3fff, data.readUInt16LE(8) & 0x3fff);
}

/** Still or animated. The RIFF length and the chunk walk both end exactly at the last byte. */
function webpDimensions(bytes: Buffer): { width: number; height: number } {
  if (bytes.length < 20 || bytes.readUInt32LE(4) !== bytes.length - 8) invalidImage();
  let offset = 12;
  let canvas: { width: number; height: number } | undefined;
  let sawImage = false;
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString("latin1", offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    const end = offset + 8 + length + (length & 1);
    if (end > bytes.length) invalidImage();
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "VP8X") {
      if (offset !== 12 || length !== 10) invalidImage();
      canvas = dimensions(data.readUIntLE(4, 3) + 1, data.readUIntLE(7, 3) + 1);
    } else if (type === "VP8 " || type === "VP8L") {
      const frame = webpBitstreamDimensions(type, data);
      canvas ??= frame;
      sawImage = true;
    } else if (!canvas) invalidImage();
    else if (type === "ANMF") sawImage = true;
    offset = end;
  }
  if (offset !== bytes.length || !canvas || !sawImage) invalidImage();
  return canvas;
}

function encodedSize(image: InputImage): number {
  if (
    !image ||
    typeof image.data !== "string" ||
    typeof image.mimeType !== "string" ||
    !FILE_EXTENSIONS.has(image.mimeType) ||
    image.data.length === 0 ||
    image.data.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 ||
    image.data.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)
  )
    invalidImage();
  let padding = 0;
  if (image.data.endsWith("==")) padding = 2;
  else if (image.data.endsWith("=")) padding = 1;
  const size = (image.data.length / 4) * 3 - padding;
  if (size === 0 || size > MAX_IMAGE_BYTES) invalidImage();
  return size;
}

/** Inspect every envelope before allocating decoded base64 for any member. */
export function preflightImages(images: readonly InputImage[]): PreflightImage[] {
  let aggregate = 0;
  let wire = 2;
  for (const image of images) {
    aggregate += encodedSize(image);
    wire += image.data.length + image.mimeType.length + 32;
    if (aggregate > MAX_IMAGES_BYTES || wire > MAX_IMAGE_WIRE_BYTES) invalidImage();
  }
  return images.map((image) => {
    const bytes = Buffer.from(image.data, "base64");
    if (bytes.toString("base64") !== image.data) invalidImage();
    let size: { width: number; height: number };
    if (image.mimeType === "image/png" && bytes.subarray(0, 8).equals(signature))
      size = pngDimensions(bytes);
    else if (
      image.mimeType === "image/jpeg" &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255
    )
      size = jpegDimensions(bytes);
    else if (image.mimeType === "image/gif" && /^GIF8[79]a/.test(bytes.toString("latin1", 0, 6)))
      size = gifDimensions(bytes);
    else if (
      image.mimeType === "image/webp" &&
      bytes.toString("latin1", 0, 4) === "RIFF" &&
      bytes.toString("latin1", 8, 12) === "WEBP"
    )
      size = webpDimensions(bytes);
    else invalidImage();
    return { bytes, ...size };
  });
}
