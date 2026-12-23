import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  NATIVE_CLIPBOARD_IMAGE_MAX_BYTES,
  decodeNativeClipboardBase64,
  encodeNativeClipboardBase64,
  inspectNativeClipboardPng,
  isValidNativeClipboardPng,
} from "./native-clipboard-image";
import {
  NativeClipboardResultSchema,
  StreamDesktopClipboardReadRequestSchema,
  StreamDesktopClipboardWriteRequestSchema,
  isValidNativeClipboardRequest,
} from "./whole-desktop";

function crc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
/** A structurally valid PNG whose header claims any size; the pixel data is one filtered row. */
function png(width: number, height: number, extra: { noEnd?: boolean; trailing?: number } = {}) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = 6;
  const parts = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", new Uint8Array(deflateSync(Buffer.alloc(5)))),
    ...(extra.noEnd ? [] : [chunk("IEND", new Uint8Array())]),
    ...(extra.trailing ? [new Uint8Array(extra.trailing)] : []),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

describe("clipboard PNG validation", () => {
  it("accepts a well-formed PNG and reports its size", () => {
    expect(inspectNativeClipboardPng(png(2, 3))).toEqual({ width: 2, height: 3 });
  });
  it("rejects a decode bomb by header size before anything is decoded", () => {
    expect(inspectNativeClipboardPng(png(16_385, 1))).toBeNull();
    expect(inspectNativeClipboardPng(png(6_000, 6_000))).toBeNull();
    expect(inspectNativeClipboardPng(png(0, 4))).toBeNull();
    expect(inspectNativeClipboardPng(png(4_000, 4_000))).not.toBeNull();
  });
  it("rejects other formats, truncation, corruption, a missing end, and trailing bytes", () => {
    const good = png(2, 2);
    expect(inspectNativeClipboardPng(new TextEncoder().encode("GIF89a".repeat(20)))).toBeNull();
    expect(inspectNativeClipboardPng(good.subarray(0, good.length - 5))).toBeNull();
    const corrupt = good.slice();
    corrupt[20] ^= 0xff;
    expect(inspectNativeClipboardPng(corrupt)).toBeNull();
    expect(inspectNativeClipboardPng(png(2, 2, { noEnd: true }))).toBeNull();
    expect(inspectNativeClipboardPng(png(2, 2, { trailing: 4 }))).toBeNull();
  });
  it("rejects anything over the byte cap", () => {
    expect(
      inspectNativeClipboardPng(new Uint8Array(NATIVE_CLIPBOARD_IMAGE_MAX_BYTES + 1)),
    ).toBeNull();
  });
  it("round-trips strict base64 and refuses malformed text", () => {
    const bytes = png(2, 2);
    const text = encodeNativeClipboardBase64(bytes);
    expect(text).toBe(Buffer.from(bytes).toString("base64"));
    expect(decodeNativeClipboardBase64(text)).toEqual(bytes);
    expect(decodeNativeClipboardBase64(`${text.slice(0, -4)} ===`)).toBeNull();
    expect(decodeNativeClipboardBase64("abc")).toBeNull();
    expect(isValidNativeClipboardPng(text)).toBe(true);
    expect(isValidNativeClipboardPng(`${text}A`)).toBe(false);
    expect(isValidNativeClipboardPng(42)).toBe(false);
  });
});

describe("clipboard request and result shapes", () => {
  const image = encodeNativeClipboardBase64(png(2, 2));
  it("accepts text or png writes, never both or neither", () => {
    expect(isValidNativeClipboardRequest("write", "hi")).toBe(true);
    expect(isValidNativeClipboardRequest("write", undefined, { png: image })).toBe(true);
    expect(isValidNativeClipboardRequest("write", "hi", { png: image })).toBe(false);
    expect(isValidNativeClipboardRequest("write", undefined)).toBe(false);
    expect(isValidNativeClipboardRequest("write", undefined, { png: "AAAA" })).toBe(false);
  });
  it("keeps sync, images and auto on the right operation", () => {
    expect(isValidNativeClipboardRequest("read", undefined)).toBe(true);
    expect(isValidNativeClipboardRequest("read", undefined, { sync: true, images: true })).toBe(
      true,
    );
    expect(isValidNativeClipboardRequest("read", undefined, { images: true })).toBe(false);
    expect(isValidNativeClipboardRequest("read", undefined, { auto: true })).toBe(false);
    expect(isValidNativeClipboardRequest("write", "x", { sync: true })).toBe(false);
  });
  it("an old reader of the manual messages is unaffected", () => {
    const manual = {
      type: "stream.desktop.clipboard.read.request",
      requestId: "r",
      sessionId: "s",
      authorized: true,
    };
    expect(StreamDesktopClipboardReadRequestSchema.safeParse(manual).success).toBe(true);
    expect(
      StreamDesktopClipboardWriteRequestSchema.safeParse({
        ...manual,
        type: "stream.desktop.clipboard.write.request",
        text: "hello",
      }).success,
    ).toBe(true);
    expect(
      StreamDesktopClipboardWriteRequestSchema.safeParse({
        ...manual,
        type: "stream.desktop.clipboard.write.request",
        png: "AAAA",
      }).success,
    ).toBe(false);
  });
  it("carries image, concealed and empty results with a valid PNG only", () => {
    expect(
      NativeClipboardResultSchema.safeParse({ status: "image", format: "png", base64: image })
        .success,
    ).toBe(true);
    expect(
      NativeClipboardResultSchema.safeParse({ status: "image", format: "png", base64: "AAAA" })
        .success,
    ).toBe(false);
    expect(NativeClipboardResultSchema.safeParse({ status: "concealed" }).success).toBe(true);
    expect(NativeClipboardResultSchema.safeParse({ status: "empty" }).success).toBe(true);
  });
});
