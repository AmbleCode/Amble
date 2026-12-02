import { describe, expect, it } from "vitest";
import { toByteArray } from "base64-js";
import { unzlibSync } from "fflate";
import { normalizeStoredHostAppearance } from "./appearance";
import { UploadedHostIconSchema as HostIconSchema } from "@/features/host-presence/hosts/icons/index";
import { isIconPng } from "./icon-image";
import { HOST_ICON_ICO_FIXTURE } from "./uploaded-icon.fixture";
import { HostIconFileError, MAX_HOST_ICON_FILE_BYTES, readUploadedHostIcon } from "./uploaded-icon";

function bitmapIcon(depth: number, alpha: boolean): Uint8Array {
  const paletteSize = depth <= 8 ? 8 : 0;
  const rowSize = Math.ceil((2 * depth) / 32) * 4;
  const length = 40 + paletteSize + rowSize * 2 + 8;
  const bytes = new Uint8Array(22 + length);
  const view = new DataView(bytes.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  bytes[6] = 2;
  bytes[7] = 2;
  view.setUint16(10, 1, true);
  view.setUint16(12, depth, true);
  view.setUint32(14, length, true);
  view.setUint32(18, 22, true);
  view.setUint32(22, 40, true);
  view.setInt32(26, 2, true);
  view.setInt32(30, 4, true);
  view.setUint16(34, 1, true);
  view.setUint16(36, depth, true);
  const pixels = 62 + paletteSize;
  if (paletteSize) {
    view.setUint32(54, 2, true);
    bytes[68] = 255; // Palette index 1 is red.
    bytes[pixels] = 1 << (8 - depth);
    bytes[pixels + rowSize] = bytes[pixels]!;
  } else {
    for (const row of [0, 1]) {
      bytes[pixels + row * rowSize + 2] = 255;
      bytes[pixels + row * rowSize + depth / 8 + 1] = 255;
      if (alpha && depth === 32) {
        bytes[pixels + row * rowSize + 3] = 128;
        bytes[pixels + row * rowSize + 7] = 255;
      }
    }
  }
  bytes[pixels + rowSize * 2 + 4] = 0x40; // Top-right pixel is transparent in the AND mask.
  return bytes;
}

function pngPixels(dataUrl: string): Uint8Array {
  const png = toByteArray(dataUrl.split(",")[1]!);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  while (offset < png.length) {
    const length = view.getUint32(offset);
    if (view.getUint32(offset + 4) === 0x49444154)
      return unzlibSync(png.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  throw new Error("Missing PNG pixels");
}

describe("uploaded computer icons", () => {
  it("extracts a real PNG ICO frame and preserves it in the appearance registry", () => {
    const icon = readUploadedHostIcon("Computer.ICO", toByteArray(HOST_ICON_ICO_FIXTURE));
    expect(HostIconSchema.parse(icon)).toEqual(icon);
    const appearance = { color: "amber", badgeDisplay: "icon", icon };
    // An earlier build stored the icon object; it now rides in the loose string as its data URL.
    expect(normalizeStoredHostAppearance(JSON.parse(JSON.stringify(appearance)))).toEqual({
      ...appearance,
      icon: icon.dataUrl,
    });
    const png = toByteArray(icon.dataUrl.split(",")[1]!);
    expect(isIconPng(png, 32, 32)).toBe(true);
  });

  it.each([1, 4, 8, 24, 32])(
    "converts a %s-bit bitmap frame, including its transparency mask",
    (depth) => {
      const icon = readUploadedHostIcon("bitmap.ico", bitmapIcon(depth, false));
      expect(HostIconSchema.safeParse(icon).success).toBe(true);
      const pixels = pngPixels(icon.dataUrl);
      expect(Array.from(pixels.slice(1, 5))).toEqual([255, 0, 0, 255]);
      expect(pixels[8]).toBe(0);
      expect(pixels[17]).toBe(255);
    },
  );

  it("preserves 32-bit partial alpha rather than replacing it with the legacy mask", () => {
    const icon = readUploadedHostIcon("alpha.ico", bitmapIcon(32, true));
    const pixels = pngPixels(icon.dataUrl);
    expect(pixels[4]).toBe(128);
    expect(pixels[8]).toBe(255);
  });

  it("rejects non-icons, truncated directories, out-of-range frames and corrupted PNG data", () => {
    const valid = toByteArray(HOST_ICON_ICO_FIXTURE);
    expect(() => readUploadedHostIcon("wrong.png", valid)).toThrow("HOST_ICON_INVALID");
    expect(() => readUploadedHostIcon("bad.ico", valid.subarray(0, 21))).toThrow(
      "HOST_ICON_INVALID",
    );
    const beyond = valid.slice();
    new DataView(beyond.buffer).setUint32(18, valid.length, true);
    expect(() => readUploadedHostIcon("bad.ico", beyond)).toThrow("HOST_ICON_INVALID");
    const corrupt = valid.slice();
    corrupt[corrupt.length - 1]! ^= 1;
    expect(() => readUploadedHostIcon("bad.ico", corrupt)).toThrow("HOST_ICON_INVALID");
    const cursor = valid.slice();
    cursor[2] = 2;
    expect(() => readUploadedHostIcon("cursor.ico", cursor)).toThrow("HOST_ICON_INVALID");
  });

  it("bounds input size and prevents stored icons from referencing external resources", () => {
    expect(() =>
      readUploadedHostIcon("large.ico", new Uint8Array(MAX_HOST_ICON_FILE_BYTES + 1)),
    ).toThrow(HostIconFileError);
    for (const dataUrl of [
      "https://example.com/icon.png",
      "file:///private/icon.png",
      "data:image/svg+xml;base64,PHN2Zy8+",
      "data:image/png;base64,eA==",
    ]) {
      expect(HostIconSchema.safeParse({ type: "uploaded", dataUrl }).success).toBe(false);
    }
  });
});
