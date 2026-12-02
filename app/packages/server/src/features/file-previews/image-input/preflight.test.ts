import { expect, test } from "vitest";
import { MAX_IMAGE_BYTES, MAX_IMAGES_BYTES, pngCrc, preflightImages } from "./preflight.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
  "base64",
);
const jpeg = Buffer.from(
  "/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAAPwA//9k=",
  "base64",
);
const image = (bytes: Buffer, mimeType = "image/png") => ({
  data: bytes.toString("base64"),
  mimeType,
});

// Fixture CRC is bitwise, independent of the production table implementation.
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length);
  body.copy(result, 4);
  result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
  return result;
}

test("image preflight accepts canonical still PNG/JPEG and does not invent an image-count quota", () => {
  const values = preflightImages([image(png), image(jpeg, "image/jpeg")]);
  expect(values.map(({ width, height }) => [width, height])).toEqual([
    [2, 2],
    [1, 1],
  ]);
  expect(preflightImages(Array.from({ length: 17 }, () => image(png)))).toHaveLength(17);
  expect(preflightImages([])).toEqual([]);
});

test("PNG CRC guard matches independent known vectors", () => {
  expect(pngCrc(Buffer.from("123456789"))).toBe(0xcbf43926);
  expect(pngCrc(Buffer.from("IEND"))).toBe(0xae426082);
});

test.each(["", "AAAA=", "AB==", "AAAA\n", "!!!!", "data:image/png;base64,AAAA"])(
  "image preflight rejects malformed/noncanonical base64 %s",
  (data) => {
    expect(() => preflightImages([{ data, mimeType: "image/png" }])).toThrow(
      "IMAGE_ATTACHMENT_INVALID",
    );
  },
);

test("image preflight rejects byte and aggregate excess before container decoding", () => {
  const atLimit = "AAAA".repeat(MAX_IMAGE_BYTES / 3);
  expect(() => preflightImages([{ data: atLimit + "AAAA", mimeType: "image/png" }])).toThrow(
    "IMAGE_ATTACHMENT_INVALID",
  );
  expect(MAX_IMAGES_BYTES).toBe(MAX_IMAGE_BYTES * 2);
  expect(() =>
    preflightImages(Array.from({ length: 3 }, () => ({ data: atLimit, mimeType: "image/png" }))),
  ).toThrow("IMAGE_ATTACHMENT_INVALID");
});

test.each(["image/jpeg", "image/jpg", "image/gif", "IMAGE/PNG"])(
  "image preflight denies unsupported/spoofed MIME %s",
  (mimeType) => {
    expect(() => preflightImages([image(png, mimeType)])).toThrow("IMAGE_ATTACHMENT_INVALID");
  },
);

test("image preflight rejects bad CRC even when the native decoder may accept it", () => {
  const invalid = Buffer.from(png);
  invalid[invalid.length - 13] ^= 255;
  expect(() => preflightImages([image(invalid)])).toThrow("IMAGE_ATTACHMENT_INVALID");
});

test.each(["acTL", "fcTL", "fdAT", "ABCD"])(
  "image preflight rejects animation/unknown critical chunk %s with valid CRC",
  (type) => {
    const invalid = Buffer.concat([
      png.subarray(0, 33),
      chunk(type, Buffer.alloc(8)),
      png.subarray(33),
    ]);
    expect(() => preflightImages([image(invalid)])).toThrow("IMAGE_ATTACHMENT_INVALID");
  },
);

test.each([
  [0, 2],
  [4097, 4096],
  [0xffffffff, 0xffffffff],
])("image preflight bounds dimensions %s", (width, height) => {
  const header = Buffer.from(png.subarray(16, 29));
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  const invalid = Buffer.concat([png.subarray(0, 8), chunk("IHDR", header), png.subarray(33)]);
  expect(() => preflightImages([image(invalid)])).toThrow("IMAGE_ATTACHMENT_INVALID");
});

test("image preflight rejects truncated containers and trailing/second-image data", () => {
  for (const invalid of [png.subarray(0, -1), Buffer.concat([png, Buffer.from([0])])])
    expect(() => preflightImages([image(invalid)])).toThrow("IMAGE_ATTACHMENT_INVALID");
  for (const invalid of [
    jpeg.subarray(0, -2),
    Buffer.concat([jpeg, jpeg]),
    Buffer.concat([jpeg, Buffer.from([0])]),
  ])
    expect(() => preflightImages([image(invalid, "image/jpeg")])).toThrow(
      "IMAGE_ATTACHMENT_INVALID",
    );
});
