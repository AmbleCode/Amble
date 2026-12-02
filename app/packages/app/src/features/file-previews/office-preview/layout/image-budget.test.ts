import { expect, test } from "vitest";
import { PNG_1X1 } from "./odf-fixtures";
import { rasterPixels } from "./image-budget";

function join(...parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}
function pngChunk(type: string, values: number[]) {
  const bytes = new Uint8Array(12 + values.length * 4),
    view = new DataView(bytes.buffer);
  view.setUint32(0, values.length * 4);
  bytes.set(new TextEncoder().encode(type), 4);
  values.forEach((value, index) => view.setUint32(8 + index * 4, value));
  return bytes;
}
function animation(count: number, frameWidth = 1, x = 0) {
  const frame = new Uint8Array(38),
    view = new DataView(frame.buffer);
  view.setUint32(0, 26);
  frame.set(new TextEncoder().encode("fcTL"), 4);
  view.setUint32(12, frameWidth);
  view.setUint32(16, 1);
  view.setUint32(20, x);
  return join(PNG_1X1.subarray(0, 33), pngChunk("acTL", [count, 0]), frame, PNG_1X1.subarray(33));
}
test("counts admitted APNG frames and refuses count/geometry contradictions before decoding", () => {
  expect(rasterPixels(animation(1))).toBe(1);
  expect(() => rasterPixels(animation(2))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  expect(() => rasterPixels(animation(1, 2))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  expect(() => rasterPixels(animation(1, 1, 1))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  expect(() => rasterPixels(animation(0))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  expect(() => rasterPixels(join(PNG_1X1, new Uint8Array([0])))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
});
test("checks GIF actual frame rectangle and truncated image sub-blocks", () => {
  const gif = Uint8Array.from(
    Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"),
  );
  expect(rasterPixels(gif)).toBe(1);
  const frame = gif.indexOf(44, 13);
  const large = gif.slice();
  large[frame + 5] = 2;
  expect(() => rasterPixels(large)).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  const shifted = gif.slice();
  shifted[frame + 1] = 1;
  expect(() => rasterPixels(shifted)).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  expect(() => rasterPixels(gif.subarray(0, gif.length - 2))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
});
function webpChunk(type: string, data: Uint8Array) {
  const bytes = new Uint8Array(8 + data.length + (data.length & 1));
  bytes.set(new TextEncoder().encode(type));
  new DataView(bytes.buffer).setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
}
function webpFrame(canvas = 1, rectangle = 1, bitmap = 1) {
  const header = new Uint8Array(10);
  header[0] = 2;
  header[4] = canvas - 1;
  const frame = new Uint8Array(16);
  frame[6] = rectangle - 1;
  const image = new Uint8Array(5);
  image[0] = 47;
  image[1] = bitmap - 1;
  const body = join(
    webpChunk("VP8X", header),
    webpChunk("ANIM", new Uint8Array(6)),
    webpChunk("ANMF", join(frame, webpChunk("VP8L", image))),
  );
  const prefix = new Uint8Array(12);
  prefix.set(new TextEncoder().encode("RIFF"));
  prefix.set(new TextEncoder().encode("WEBP"), 8);
  new DataView(prefix.buffer).setUint32(4, body.length + 4, true);
  return join(prefix, body);
}
test("checks WebP frame rectangles, actual bitmap geometry and RIFF boundaries", () => {
  expect(rasterPixels(webpFrame())).toBe(1);
  expect(() => rasterPixels(webpFrame(1, 2, 2))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  expect(() => rasterPixels(webpFrame(2, 1, 2))).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  const truncated = webpFrame();
  truncated[4]--;
  expect(() => rasterPixels(truncated)).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
  const missing = webpFrame().subarray(0, 30).slice();
  new DataView(missing.buffer).setUint32(4, 22, true);
  expect(() => rasterPixels(missing)).toThrowError(
    expect.objectContaining({ code: "OFFICE_INVALID" }),
  );
});
