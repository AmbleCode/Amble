import { OfficeReadError } from "../model";
interface Dimensions {
  width: number;
  height: number;
  frames?: number;
}
const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));
function bounded({ width, height, frames = 1 }: Dimensions): number {
  if (![width, height, frames].every((value) => Number.isSafeInteger(value) && value > 0))
    throw new OfficeReadError("OFFICE_INVALID");
  const pixels = width * height * frames;
  if (width > 12000 || height > 12000 || width * height > 16_000_000 || pixels > 32_000_000)
    throw new OfficeReadError("OFFICE_LIMIT");
  return pixels;
}
function pngFrame(view: DataView, offset: number, length: number, width: number, height: number) {
  if (length !== 26) throw new OfficeReadError("OFFICE_INVALID");
  const frameWidth = view.getUint32(offset + 12),
    frameHeight = view.getUint32(offset + 16),
    x = view.getUint32(offset + 20),
    y = view.getUint32(offset + 24);
  if (!frameWidth || !frameHeight || x + frameWidth > width || y + frameHeight > height)
    throw new OfficeReadError("OFFICE_INVALID");
}
function pngHeader(bytes: Uint8Array, view: DataView) {
  if (
    bytes.length < 24 ||
    ascii(bytes, 1, 7) !== "PNG\r\n\x1a\n" ||
    view.getUint32(8) !== 13 ||
    ascii(bytes, 12, 4) !== "IHDR"
  )
    throw new OfficeReadError("OFFICE_INVALID");
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
function png(bytes: Uint8Array, view: DataView): Dimensions {
  const { width, height } = pngHeader(bytes, view);
  let offset = 8,
    chunks = 0,
    frames = 1,
    actualFrames = 0,
    animated = false;
  while (offset + 12 <= bytes.length) {
    if (++chunks > 2000) throw new OfficeReadError("OFFICE_LIMIT");
    const length = view.getUint32(offset),
      type = ascii(bytes, offset + 4, 4);
    if (length > bytes.length - offset - 12) throw new OfficeReadError("OFFICE_INVALID");
    if (type === "acTL") {
      if (length !== 8 || animated || actualFrames) throw new OfficeReadError("OFFICE_INVALID");
      animated = true;
      frames = view.getUint32(offset + 8);
      if (!frames) throw new OfficeReadError("OFFICE_INVALID");
      bounded({ width, height, frames });
    }
    if (type === "fcTL") {
      pngFrame(view, offset, length, width, height);
      if (!animated || ++actualFrames > frames) throw new OfficeReadError("OFFICE_INVALID");
    }
    offset += length + 12;
    if (type === "IEND") {
      if (length !== 0 || offset !== bytes.length || (animated && actualFrames !== frames))
        throw new OfficeReadError("OFFICE_INVALID");
      return { width, height, frames };
    }
  }
  throw new OfficeReadError("OFFICE_INVALID");
}
function gif(bytes: Uint8Array, view: DataView): Dimensions {
  if (bytes.length < 13 || !["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6)))
    throw new OfficeReadError("OFFICE_INVALID");
  const width = view.getUint16(6, true),
    height = view.getUint16(8, true);
  let offset = 13 + (bytes[10] & 128 ? 3 * 2 ** ((bytes[10] & 7) + 1) : 0),
    frames = 0,
    blocks = 0;
  function skipSubBlocks() {
    while (offset < bytes.length) {
      if (++blocks > 100000) throw new OfficeReadError("OFFICE_LIMIT");
      const size = bytes[offset++];
      if (!size) return;
      if (size > bytes.length - offset) throw new OfficeReadError("OFFICE_INVALID");
      offset += size;
    }
    throw new OfficeReadError("OFFICE_INVALID");
  }
  while (offset < bytes.length) {
    if (++blocks > 100000) throw new OfficeReadError("OFFICE_LIMIT");
    const marker = bytes[offset++];
    if (marker === 59) {
      if (offset !== bytes.length || !frames) throw new OfficeReadError("OFFICE_INVALID");
      return { width, height, frames };
    }
    if (marker === 33) {
      if (offset >= bytes.length) throw new OfficeReadError("OFFICE_INVALID");
      offset++;
      skipSubBlocks();
      continue;
    }
    if (marker !== 44 || offset + 9 > bytes.length) throw new OfficeReadError("OFFICE_INVALID");
    const x = view.getUint16(offset, true),
      y = view.getUint16(offset + 2, true),
      frameWidth = view.getUint16(offset + 4, true),
      frameHeight = view.getUint16(offset + 6, true);
    if (!frameWidth || !frameHeight || x + frameWidth > width || y + frameHeight > height)
      throw new OfficeReadError("OFFICE_INVALID");
    if (++frames * width * height > 32_000_000) throw new OfficeReadError("OFFICE_LIMIT");
    const flags = bytes[offset + 8];
    offset += 9 + (flags & 128 ? 3 * 2 ** ((flags & 7) + 1) : 0) + 1;
    skipSubBlocks();
  }
  throw new OfficeReadError("OFFICE_INVALID");
}
function webpBitmap(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  length: number,
): Dimensions | null {
  const type = ascii(bytes, offset, 4),
    start = offset + 8;
  if (
    type === "VP8 " &&
    length >= 10 &&
    bytes[start + 3] === 157 &&
    bytes[start + 4] === 1 &&
    bytes[start + 5] === 42
  )
    return {
      width: view.getUint16(start + 6, true) & 16383,
      height: view.getUint16(start + 8, true) & 16383,
    };
  if (type === "VP8L" && length >= 5 && bytes[start] === 47) {
    const bits = view.getUint32(start + 1, true);
    return { width: 1 + (bits & 16383), height: 1 + ((bits >>> 14) & 16383) };
  }
  return null;
}
function webpFrame(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  length: number,
  width: number,
  height: number,
) {
  if (length < 16) throw new OfficeReadError("OFFICE_INVALID");
  const u24 = (position: number) =>
    bytes[position] + (bytes[position + 1] << 8) + (bytes[position + 2] << 16);
  const x = 2 * u24(offset + 8),
    y = 2 * u24(offset + 11),
    frameWidth = 1 + u24(offset + 14),
    frameHeight = 1 + u24(offset + 17);
  if (x + frameWidth > width || y + frameHeight > height)
    throw new OfficeReadError("OFFICE_INVALID");
  let position = offset + 24,
    bitmap = false,
    chunks = 0;
  const end = offset + 8 + length;
  while (position + 8 <= end) {
    if (++chunks > 2000) throw new OfficeReadError("OFFICE_LIMIT");
    const size = view.getUint32(position + 4, true);
    if (size > end - position - 8) throw new OfficeReadError("OFFICE_INVALID");
    const image = webpBitmap(bytes, view, position, size);
    if (image) {
      if (bitmap || image.width !== frameWidth || image.height !== frameHeight)
        throw new OfficeReadError("OFFICE_INVALID");
      bounded(image);
      bitmap = true;
    }
    position += 8 + size + (size & 1);
  }
  if (!bitmap || position !== end) throw new OfficeReadError("OFFICE_INVALID");
}
interface WebpState {
  width: number;
  height: number;
  frames: number;
  bitmaps: number;
  animation: boolean;
  animated: boolean;
}
function webpChunk(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  length: number,
  state: WebpState,
) {
  const kind = ascii(bytes, offset, 4);
  if (kind === "ANIM") {
    if (length !== 6 || state.animation || state.frames || !state.animated)
      throw new OfficeReadError("OFFICE_INVALID");
    state.animation = true;
  }
  if (kind === "ANMF") {
    if (!state.animated || !state.animation) throw new OfficeReadError("OFFICE_INVALID");
    webpFrame(bytes, view, offset, length, state.width, state.height);
    state.frames++;
    bounded({ width: state.width, height: state.height, frames: state.frames });
  }
  const image = webpBitmap(bytes, view, offset, length);
  if (
    image &&
    (++state.bitmaps > 1 ||
      image.width !== state.width ||
      image.height !== state.height ||
      state.animated)
  )
    throw new OfficeReadError("OFFICE_INVALID");
}
function webp(bytes: Uint8Array, view: DataView): Dimensions {
  if (view.getUint32(4, true) + 8 !== bytes.length) throw new OfficeReadError("OFFICE_INVALID");
  const type = ascii(bytes, 12, 4),
    firstLength = view.getUint32(16, true);
  if (firstLength > bytes.length - 20) throw new OfficeReadError("OFFICE_INVALID");
  const bitmap = webpBitmap(bytes, view, 12, firstLength);
  if (bitmap) {
    if (20 + firstLength + (firstLength & 1) !== bytes.length)
      throw new OfficeReadError("OFFICE_INVALID");
    return bitmap;
  }
  if (type !== "VP8X" || firstLength !== 10) throw new OfficeReadError("OFFICE_INVALID");
  const width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
    height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
  let offset = 12,
    chunks = 0;
  const state = {
    width,
    height,
    frames: 0,
    bitmaps: 0,
    animation: false,
    animated: Boolean(bytes[20] & 2),
  };
  while (offset + 8 <= bytes.length) {
    if (++chunks > 2000) throw new OfficeReadError("OFFICE_LIMIT");
    const length = view.getUint32(offset + 4, true);
    if (length > bytes.length - offset - 8) throw new OfficeReadError("OFFICE_INVALID");
    webpChunk(bytes, view, offset, length, state);
    offset += 8 + length + (length & 1);
  }
  if (offset !== bytes.length || (state.frames === 0 && state.bitmaps !== 1))
    throw new OfficeReadError("OFFICE_INVALID");
  return { width, height, frames: Math.max(1, state.frames) };
}
export function rasterMime(bytes: Uint8Array): string | null {
  if (bytes[0] === 137 && ascii(bytes, 1, 3) === "PNG") return "image/png";
  if (ascii(bytes, 0, 3) === "GIF") return "image/gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
  if (bytes[0] === 255 && bytes[1] === 216) return "image/jpeg";
  return null;
}
function jpeg(bytes: Uint8Array, view: DataView): Dimensions {
  let offset = 2,
    markers = 0;
  while (offset + 4 <= bytes.length) {
    if (++markers > 4096) throw new OfficeReadError("OFFICE_LIMIT");
    if (bytes[offset++] !== 255) break;
    while (bytes[offset] === 255) offset++;
    if (offset + 3 > bytes.length) break;
    const marker = bytes[offset++];
    if (marker === 218 || marker === 217) break;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if ([192, 193, 194].includes(marker) && length >= 8)
      return { height: view.getUint16(offset + 3), width: view.getUint16(offset + 5) };
    offset += length;
  }
  throw new OfficeReadError("OFFICE_INVALID");
}
/** Count raster pixels, including animation frames, before a browser/native decoder sees bytes. */
export function rasterPixels(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 4 && bytes[0] === 137 && ascii(bytes, 1, 3) === "PNG")
    return bounded(png(bytes, view));
  if (ascii(bytes, 0, 3) === "GIF") return bounded(gif(bytes, view));
  if (bytes.length >= 30 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP")
    return bounded(webp(bytes, view));
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216) return bounded(jpeg(bytes, view));
  return null;
}
