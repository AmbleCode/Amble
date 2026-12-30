import { describe, expect, it } from "vitest";
import { sanitizeImageForSend } from "./image-sanitizer";
import { MAX_IMAGE_BYTES, MAX_PREPARED_IMAGES_BYTES } from "./image-preparation";
import { encodeAttachmentsForSend } from "./service";
import { __setAttachmentStoreForTests } from "./store";
import { createIndexedDbAttachmentStore } from "./web/indexeddb-attachment-store";

function encode(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}
function decode(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (byte) => byte.charCodeAt(0));
}
function canvasImage(mime: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 3;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "rgba(255, 0, 0, 0.5)";
  context.fillRect(0, 0, 2, 3);
  return decode(canvas.toDataURL(mime).split(",")[1]);
}
function noisyImage(mime: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 2048;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(canvas.width, canvas.height);
  let seed = 12345;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      image.data[offset + channel] = seed >>> 24;
    }
    image.data[offset + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const data = canvas.toDataURL(mime, 0.85).split(",")[1];
  canvas.width = canvas.height = 0;
  return data;
}
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, -4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return chunk;
}
function insertPngChunk(bytes: Uint8Array, type: string, data: Uint8Array): Uint8Array {
  const chunk = pngChunk(type, data);
  const output = new Uint8Array(bytes.length + chunk.length);
  output.set(bytes.subarray(0, 33));
  output.set(chunk, 33);
  output.set(bytes.subarray(33), 33 + chunk.length);
  return output;
}
async function pixels(data: string) {
  const bitmap = await createImageBitmap(new Blob([decode(data) as BlobPart]));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const result = {
    width: bitmap.width,
    height: bitmap.height,
    pixel: Array.from(context.getImageData(0, 0, 1, 1).data),
  };
  bitmap.close();
  return result;
}
describe("actual image metadata removal", () => {
  it.each(["image/png", "image/jpeg"])(
    "prepares a detailed %s screenshot/photo within the model budget",
    async (mimeType) => {
      const data = noisyImage(mimeType);
      if (mimeType === "image/png") expect(atob(data).length).toBeGreaterThan(MAX_IMAGE_BYTES);
      const result = await sanitizeImageForSend({ data, mimeType });
      expect(atob(result.data).length).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
      const rendered = await pixels(result.data);
      expect(rendered.width).toBeLessThanOrEqual(2000);
      expect(rendered.height).toBe(rendered.width);
    },
  );
  it("fits several persisted screenshots into one batch and retains originals after reopening storage", async () => {
    const store = createIndexedDbAttachmentStore();
    const data = noisyImage("image/png");
    const attachment = await store.save({
      mimeType: "image/png",
      fileName: "screenshot.png",
      source: { kind: "bytes", bytes: decode(data) },
    });
    __setAttachmentStoreForTests(store);
    try {
      const batch = await encodeAttachmentsForSend(Array.from({ length: 4 }, () => attachment));
      expect(batch).toHaveLength(4);
      expect(batch!.reduce((size, image) => size + atob(image.data).length, 0)).toBeLessThanOrEqual(
        MAX_PREPARED_IMAGES_BYTES,
      );
      const reopened = createIndexedDbAttachmentStore();
      expect(await reopened.encodeBase64({ attachment })).toBe(data);
      // A subsequent retry reads the unchanged original and prepares it again.
      __setAttachmentStoreForTests(reopened);
      await expect(encodeAttachmentsForSend([attachment])).resolves.toHaveLength(1);
    } finally {
      __setAttachmentStoreForTests(null);
      await store.delete({ attachment });
    }
  });
  it.each([
    [2000, 1125],
    [3840, 2160],
  ])("keeps a %i x %i screenshot at up to 2000 px on its long side", async (width, height) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "black";
    context.font = "16px monospace";
    for (let line = 0; line < height; line += 20)
      context.fillText("const answer = await ask(question);".repeat(6), 8, line);
    const data = canvas.toDataURL("image/png").split(",")[1];
    const result = await sanitizeImageForSend({ data, mimeType: "image/png" });
    expect(atob(result.data).length).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
    expect((await pixels(result.data)).width).toBe(2000);
  });
  it.each(["image/png", "image/jpeg"])(
    "shrinks a 24 MP %s instead of refusing it",
    async (type) => {
      const canvas = document.createElement("canvas");
      canvas.width = 6000;
      canvas.height = 4000;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "white";
      context.fillRect(0, 0, 6000, 4000);
      const data = canvas.toDataURL(type).split(",")[1];
      canvas.width = canvas.height = 0;
      const result = await sanitizeImageForSend({ data, mimeType: type });
      expect(await pixels(result.data)).toMatchObject({ width: 2000, height: 1333 });
    },
  );
  it("rejects an invalid output budget before decoding", async () => {
    await expect(
      sanitizeImageForSend({ data: encode(canvasImage("image/png")), mimeType: "image/png" }, 0),
    ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
  });
  it("removes PNG ancillary metadata while retaining pixels and alpha", async () => {
    const original = canvasImage("image/png");
    const tagged = insertPngChunk(
      original,
      "tEXt",
      new TextEncoder().encode("GPS\0PRIVATE_LOCATION"),
    );
    const result = await sanitizeImageForSend({ data: encode(tagged), mimeType: "image/png" });
    expect(new TextDecoder().decode(decode(result.data))).not.toContain("PRIVATE_LOCATION");
    expect(await pixels(result.data)).toEqual(await pixels(encode(original)));
    expect((await pixels(result.data)).pixel[3]).toBe(128);
  });
  it("strips JPEG EXIF and applies orientation to the resulting pixels", async () => {
    const original = canvasImage("image/jpeg");
    // EXIF little-endian TIFF, one orientation=6 (90 degree clockwise) entry.
    const exif = new Uint8Array([
      69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0,
      0, 0, 0, 0,
    ]);
    const tagged = new Uint8Array(original.length + exif.length + 4);
    tagged.set(original.subarray(0, 2));
    tagged.set([255, 225, 0, exif.length + 2], 2);
    tagged.set(exif, 6);
    tagged.set(original.subarray(2), 6 + exif.length);
    const result = await sanitizeImageForSend({ data: encode(tagged), mimeType: "image/jpeg" });
    expect(result.mimeType).toBe("image/png");
    expect(new TextDecoder().decode(decode(result.data))).not.toContain("Exif");
    expect(await pixels(result.data)).toMatchObject({ width: 3, height: 2 });
    expect(await pixels(result.data)).toEqual(await pixels(encode(tagged)));
  });
  it("rejects animation, spoofed types and corrupt images with actionable errors", async () => {
    const animated = insertPngChunk(
      canvasImage("image/png"),
      "acTL",
      new Uint8Array([0, 0, 0, 2, 0, 0, 0, 0]),
    );
    for (const input of [
      { data: encode(animated), mimeType: "image/png" },
      { data: encode(canvasImage("image/png")), mimeType: "image/jpeg" },
      { data: "R0lGODlh", mimeType: "image/gif" },
      { data: "/9j/AAAA", mimeType: "image/jpeg" },
    ])
      await expect(sanitizeImageForSend(input)).rejects.toThrow(
        "IMAGE_ATTACHMENT_PREPARATION_FAILED",
      );
  });
});
