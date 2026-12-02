import { fromByteArray } from "base64-js";
import { zlibSync } from "fflate";
import {
  ICON_PNG_PREFIX,
  PNG_SIGNATURE,
  isIconPng,
  pngCrc,
  type UploadedHostIcon,
} from "./icon-image";

export const MAX_HOST_ICON_FILE_BYTES = 1024 * 1024;

export class HostIconFileError extends Error {
  constructor(public readonly code: "HOST_ICON_INVALID" | "HOST_ICON_TOO_LARGE") {
    super(code);
    this.name = "HostIconFileError";
  }
}

function invalid(): never {
  throw new HostIconFileError("HOST_ICON_INVALID");
}

function pngChunk(kind: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(kind), 4);
  chunk.set(data, 8);
  view.setUint32(chunk.length - 4, pngCrc(chunk.subarray(4, chunk.length - 4)));
  return chunk;
}

function encodePng(width: number, height: number, pixels: Uint8Array): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = 6; // RGBA, eight bits per channel.
  const rows = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++)
    rows.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const chunks = [
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlibSync(rows)),
    pngChunk("IEND", new Uint8Array()),
  ];
  const png = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    png.set(chunk, offset);
    offset += chunk.length;
  }
  return png;
}

// ICO bitmap frames contain bottom-up color rows followed by a one-bit AND mask.
// https://learn.microsoft.com/en-us/windows/win32/menurc/resource-file-formats
function bitmapHeader(bytes: Uint8Array, width: number, height: number) {
  if (bytes.length < 40) invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = view.getUint32(0, true);
  const storedHeight = view.getInt32(8, true);
  const depth = view.getUint16(14, true);
  if (
    ![40, 108, 124].includes(header) ||
    header > bytes.length ||
    view.getInt32(4, true) !== width ||
    Math.abs(storedHeight) !== height * 2 ||
    view.getUint16(12, true) !== 1 ||
    ![1, 4, 8, 24, 32].includes(depth) ||
    view.getUint32(16, true) !== 0
  )
    invalid();
  const colors = depth <= 8 ? view.getUint32(32, true) || 1 << depth : 0;
  if (colors > 1 << depth) invalid();
  return { header, storedHeight, depth, colors };
}

function decodeBitmap(bytes: Uint8Array, width: number, height: number): Uint8Array {
  const { header, storedHeight, depth, colors } = bitmapHeader(bytes, width, height);
  const pixelOffset = header + colors * 4;
  const stride = Math.ceil((width * depth) / 32) * 4;
  const maskStride = Math.ceil(width / 32) * 4;
  const maskOffset = pixelOffset + stride * height;
  if (maskOffset > bytes.length) invalid();
  const hasMask = maskOffset + maskStride * height <= bytes.length;
  const pixels = new Uint8Array(width * height * 4);
  let hasAlpha = false;
  for (let y = 0; y < height; y++) {
    const row = storedHeight < 0 ? y : height - y - 1;
    for (let x = 0; x < width; x++) {
      const target = (y * width + x) * 4;
      let source = pixelOffset + row * stride + x * (depth / 8);
      if (depth <= 8) {
        const packed = bytes[pixelOffset + row * stride + Math.floor((x * depth) / 8)]!;
        const index = (packed >>> (8 - depth - ((x * depth) % 8))) & ((1 << depth) - 1);
        if (index >= colors) invalid();
        source = header + index * 4;
      }
      pixels[target] = bytes[source + 2]!;
      pixels[target + 1] = bytes[source + 1]!;
      pixels[target + 2] = bytes[source]!;
      const alpha = depth === 32 ? bytes[source + 3]! : 255;
      pixels[target + 3] = alpha;
      hasAlpha ||= depth === 32 && alpha !== 0;
    }
  }
  if (!hasAlpha && !hasMask) invalid();
  if (!hasAlpha) {
    for (let y = 0; y < height; y++) {
      const row = storedHeight < 0 ? y : height - y - 1;
      for (let x = 0; x < width; x++) {
        const transparent = bytes[maskOffset + row * maskStride + (x >>> 3)]! & (0x80 >>> (x % 8));
        pixels[(y * width + x) * 4 + 3] = transparent ? 0 : 255;
      }
    }
  }
  return encodePng(width, height, pixels);
}

/** Normalize one ICO frame to a portable PNG; never retain the original file path. */
export function readUploadedHostIcon(fileName: string, bytes: Uint8Array): UploadedHostIcon {
  if (bytes.length > MAX_HOST_ICON_FILE_BYTES) throw new HostIconFileError("HOST_ICON_TOO_LARGE");
  if (!/\.ico$/i.test(fileName) || bytes.length < 22) invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true);
  const directoryEnd = 6 + count * 16;
  if (
    view.getUint16(0, true) !== 0 ||
    view.getUint16(2, true) !== 1 ||
    count < 1 ||
    count > 64 ||
    directoryEnd > bytes.length
  )
    invalid();
  const frames = Array.from({ length: count }, (_, index) => {
    const entry = 6 + index * 16;
    const width = bytes[entry] || 256;
    const height = bytes[entry + 1] || 256;
    const length = view.getUint32(entry + 8, true);
    const offset = view.getUint32(entry + 12, true);
    if (offset < directoryEnd || length < 1 || offset + length > bytes.length) invalid();
    const edge = Math.max(width, height);
    return {
      width,
      height,
      length,
      offset,
      score: edge >= 32 ? edge - 32 : 1000 - edge,
      depth: view.getUint16(entry + 6, true),
    };
  }).sort((left, right) => left.score - right.score || right.depth - left.depth);
  for (const frame of frames) {
    const data = bytes.subarray(frame.offset, frame.offset + frame.length);
    try {
      let png: Uint8Array;
      if (data[0] === PNG_SIGNATURE[0]) {
        if (!isIconPng(data, frame.width, frame.height)) invalid();
        png = data;
      } else {
        png = decodeBitmap(data, frame.width, frame.height);
      }
      return { type: "uploaded", dataUrl: ICON_PNG_PREFIX + fromByteArray(png) };
    } catch (error) {
      if (!(error instanceof HostIconFileError)) throw error;
    }
  }
  return invalid();
}
