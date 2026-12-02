import sharp from "sharp";
import { expect, test } from "vitest";
import { imageFileExtension, preflightImages } from "./preflight.js";

const image = (bytes: Buffer, mimeType: string) => ({ data: bytes.toString("base64"), mimeType });
const solid = (red: number, alpha = 1) =>
  sharp({
    create: { width: 6, height: 4, channels: 4, background: { r: red, g: 10, b: 10, alpha } },
  });
const frames = () =>
  Promise.all([0, 200].map((red) => solid(red).png().toBuffer())).then((pages) =>
    sharp(pages, { join: { animated: true } }),
  );

const encoders: Array<[string, string, () => Promise<Buffer>]> = [
  ["still GIF", "image/gif", () => solid(50).gif().toBuffer()],
  ["animated GIF", "image/gif", async () => (await frames()).gif().toBuffer()],
  ["lossy WebP", "image/webp", () => solid(50).webp().toBuffer()],
  ["lossless WebP", "image/webp", () => solid(50).webp({ lossless: true }).toBuffer()],
  ["extended WebP with alpha", "image/webp", () => solid(50, 0.5).webp().toBuffer()],
  ["animated WebP", "image/webp", async () => (await frames()).webp().toBuffer()],
];

test.each(encoders)("admits a %s at the size the decoder reports", async (_, mimeType, encode) => {
  const bytes = await encode();
  const [checked] = preflightImages([image(bytes, mimeType)]);
  // The same comparison the decoder worker makes: first frame, whole canvas.
  const decoded = await sharp(bytes, { failOn: "warning" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect([checked!.width, checked!.height]).toEqual([decoded.info.width, decoded.info.height]);
  expect([checked!.width, checked!.height]).toEqual([6, 4]);
});

test.each(encoders)("rejects a truncated or extended %s", async (_, mimeType, encode) => {
  const bytes = await encode();
  for (const invalid of [bytes.subarray(0, -1), Buffer.concat([bytes, Buffer.from([0])])])
    expect(() => preflightImages([image(invalid, mimeType)])).toThrow("IMAGE_ATTACHMENT_INVALID");
});

test("rejects a type that does not match the bytes", async () => {
  const gif = await solid(50).gif().toBuffer();
  const webp = await solid(50).webp().toBuffer();
  expect(() => preflightImages([image(gif, "image/webp")])).toThrow("IMAGE_ATTACHMENT_INVALID");
  expect(() => preflightImages([image(webp, "image/gif")])).toThrow("IMAGE_ATTACHMENT_INVALID");
});

test("bounds the declared GIF screen", async () => {
  const gif = Buffer.from(await solid(50).gif().toBuffer());
  gif.writeUInt16LE(0xffff, 6);
  gif.writeUInt16LE(0xffff, 8);
  expect(() => preflightImages([image(gif, "image/gif")])).toThrow("IMAGE_ATTACHMENT_INVALID");
});

test("names staged files only for admitted types", () => {
  expect(
    ["image/png", "image/jpeg", "image/gif", "image/webp"].map((type) => imageFileExtension(type)),
  ).toEqual(["png", "jpg", "gif", "webp"]);
  for (const type of ["image/bmp", "constructor", ""])
    expect(() => imageFileExtension(type)).toThrow("IMAGE_ATTACHMENT_INVALID");
});
