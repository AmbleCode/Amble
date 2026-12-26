import { expect, it } from "vitest";
import {
  imageBytes,
  keepsOriginalBytes,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SOURCE_PIXELS,
} from "./image-preparation";
function jpeg(width: number, height: number): string {
  return btoa(
    String.fromCharCode(
      255,
      216,
      255,
      192,
      0,
      11,
      8,
      height >> 8,
      height & 255,
      width >> 8,
      width & 255,
      1,
      1,
      17,
      0,
      255,
      217,
    ),
  );
}
it("checks JPEG declared dimensions before a decoder can allocate", () => {
  expect(imageBytes({ data: jpeg(2, 3), mimeType: "image/jpeg" })).toBeInstanceOf(Uint8Array);
  expect(() => imageBytes({ data: jpeg(65535, 65535), mimeType: "image/jpeg" })).toThrow(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED",
  );
  expect(() => imageBytes({ data: "/9j/", mimeType: "image/jpeg" })).toThrow(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED",
  );
  expect(() => imageBytes({ data: jpeg(0, 3), mimeType: "image/jpeg" })).toThrow(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED",
  );
});
it("bounds input before base64 allocation", () => {
  expect(MAX_IMAGE_PIXELS).toBe(16 * 1024 * 1024);
  expect(() =>
    imageBytes({
      data: "A".repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4),
      mimeType: "image/jpeg",
    }),
  ).toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
});

it("rejects malformed marker lengths and missing frame headers", () => {
  for (const bytes of [
    [255, 216, 255, 225, 255, 255, 0],
    [255, 216, 255, 225, 0, 1, 0],
    [255, 216, 255, 218, 0, 2],
    [255, 216, 255, 192, 0, 4, 8, 0],
    [255, 216, 255, 255, 255, 255],
  ])
    expect(() =>
      imageBytes({ data: btoa(String.fromCharCode(...bytes)), mimeType: "image/jpeg" }),
    ).toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
});

const base64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const text = (value: string) => [...value].map((character) => character.charCodeAt(0));
const gif = (width: number, height: number) =>
  base64([...text("GIF89a"), width & 255, width >> 8, height & 255, height >> 8, 0, 0, 0, 0x3b]);
function extendedWebp(flags: number): string {
  const header = [...text("RIFF"), 22, 0, 0, 0, ...text("WEBPVP8X"), 10, 0, 0, 0];
  return base64([...header, flags, 0, 0, 0, 5, 0, 0, 3, 0, 0]);
}

it("checks GIF and WebP declared dimensions", () => {
  expect(imageBytes({ data: gif(6, 4), mimeType: "image/gif" })).toBeInstanceOf(Uint8Array);
  expect(imageBytes({ data: extendedWebp(0), mimeType: "image/webp" })).toBeInstanceOf(Uint8Array);
  for (const input of [
    { data: gif(0, 4), mimeType: "image/gif" },
    { data: gif(65535, 65535), mimeType: "image/gif" },
    { data: gif(6, 4), mimeType: "image/webp" },
    { data: extendedWebp(0), mimeType: "image/gif" },
  ])
    expect(() => imageBytes(input)).toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
});

it("keeps the original bytes only where re-encoding would drop frames", () => {
  const bytes = (data: string, mimeType: string) => imageBytes({ data, mimeType });
  expect(keepsOriginalBytes("image/gif", bytes(gif(6, 4), "image/gif"))).toBe(true);
  expect(keepsOriginalBytes("image/webp", bytes(extendedWebp(2), "image/webp"))).toBe(true);
  expect(keepsOriginalBytes("image/webp", bytes(extendedWebp(0), "image/webp"))).toBe(false);
  expect(keepsOriginalBytes("image/jpeg", bytes(jpeg(2, 3), "image/jpeg"))).toBe(false);
});

it("lets a still picture over the send limit through to be shrunk, but not an animation", () => {
  const large = (data: string, mimeType: string) =>
    imageBytes({ data, mimeType }, MAX_IMAGE_BYTES, MAX_IMAGE_SOURCE_PIXELS);
  expect(large(jpeg(6000, 4000), "image/jpeg")).toBeInstanceOf(Uint8Array);
  expect(() => large(jpeg(12000, 9000), "image/jpeg")).toThrow(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED",
  );
  expect(() => large(gif(6000, 4000), "image/gif")).toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
});
