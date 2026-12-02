import { beforeEach, expect, test, vi } from "vitest";

const native = vi.hoisted(() => ({
  size: 12 * 1024 * 1024,
  outputSize: 2 * 1024 * 1024,
  outputExists: true,
  resize: vi.fn(),
  render: vi.fn(),
  save: vi.fn(),
  releaseImage: vi.fn(),
  releaseContext: vi.fn(),
  manipulate: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: native.manipulate },
  SaveFormat: { PNG: "png" },
}));
vi.mock("expo-file-system", () => ({
  File: class {
    get exists() {
      return native.outputExists;
    }
    get size() {
      return native.outputSize;
    }
  },
}));
vi.mock("expo-file-system/legacy", () => ({
  deleteAsync: native.remove,
}));
vi.mock("@/attachments/native/selected-file", () => ({
  selectedNativeFile: (uri: string, fileName: string, mimeType: string) => ({
    fileName,
    mimeType,
    byteSize: native.size,
    readBytes: vi.fn(),
    open: async () => ({ size: native.size, read: native.read }),
    uri,
  }),
}));
import { normalizePickedMediaAssets } from "./picked-media-native";

beforeEach(() => {
  vi.clearAllMocks();
  native.size = 12 * 1024 * 1024;
  native.outputSize = 2 * 1024 * 1024;
  native.outputExists = true;
  native.save.mockResolvedValue({ uri: "file:///owned-rendition.png" });
  native.render.mockResolvedValue({
    width: 1152,
    height: 1536,
    saveAsync: native.save,
    release: native.releaseImage,
  });
  native.manipulate.mockReturnValue({
    resize: native.resize,
    renderAsync: native.render,
    release: native.releaseContext,
  });
});

test("a large camera-roll photo creates one bounded image without a duplicate original file", async () => {
  const selection = await normalizePickedMediaAssets([
    {
      uri: "file:///IMG.HEIC",
      fileName: "IMG.HEIC",
      mimeType: "image/heic",
      width: 6048,
      height: 8064,
    },
  ]);
  expect(selection.files).toEqual([]);
  expect(selection.images).toHaveLength(1);
  expect(selection.images[0]).toMatchObject({ mimeType: "image/png", fileName: "IMG.png" });
  expect(native.resize).toHaveBeenCalledWith({ width: 1152, height: 1536 });
  expect(native.releaseImage).toHaveBeenCalledOnce();
  expect(native.releaseContext).toHaveBeenCalledOnce();
  await selection.dispose?.();
  expect(native.remove).toHaveBeenCalledWith("file:///owned-rendition.png", { idempotent: true });
});

test("camera-roll videos use original file uploads without image decoding", async () => {
  native.size = 800 * 1024 * 1024;
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///clip.mov", fileName: "clip.mov", mimeType: "video/quicktime", type: "video" },
  ]);
  expect(selection.files[0]).toMatchObject({
    fileName: "clip.mov",
    mimeType: "video/quicktime",
    byteSize: native.size,
  });
  expect(selection.images).toEqual([]);
  expect(native.manipulate).not.toHaveBeenCalled();
});

test.each([
  { width: 1170, height: 2532, size: 2 * 1024 * 1024 },
  { width: 1000, height: 1000, size: 8 * 1024 * 1024 },
  { width: 1000, height: 1000, size: 2 * 1024 * 1024 },
])("a still PNG at $width x $height and $size bytes attaches only its image", async (asset) => {
  native.size = asset.size;
  const png = new Uint8Array(41);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(png.buffer).setUint32(8, 13);
  png.set(new TextEncoder().encode("IHDR"), 12);
  png.set(new TextEncoder().encode("IDAT"), 37);
  native.read.mockResolvedValueOnce(png);
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///IMG_1127.png", fileName: "IMG_1127.png", mimeType: "image/png", ...asset },
  ]);
  expect(selection.files).toEqual([]);
  expect(selection.images).toEqual([
    {
      source: { kind: "file_uri", uri: "file:///owned-rendition.png" },
      mimeType: "image/png",
      fileName: "IMG_1127.png",
    },
  ]);
});

test("an over-budget rendition shrinks again without attaching the original file", async () => {
  native.outputSize = 8 * 1024 * 1024;
  native.save.mockImplementationOnce(async () => ({ uri: "file:///too-large.png" }));
  native.save.mockImplementationOnce(async () => {
    native.outputSize = 2 * 1024 * 1024;
    return { uri: "file:///smaller.png" };
  });
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///photo.heic", width: 4032, height: 3024 },
  ]);
  expect(selection.files).toEqual([]);
  expect(selection.images).toHaveLength(1);
  expect(native.remove).toHaveBeenCalledWith("file:///too-large.png", { idempotent: true });
  expect(native.resize).toHaveBeenCalledTimes(2);
});

test("a rendition that cannot be found is discarded instead of attached", async () => {
  native.outputExists = false;
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///photo.heic", width: 4032, height: 3024 },
  ]);
  expect(selection.images).toEqual([]);
  expect(selection.files).toHaveLength(1);
  expect(native.remove).toHaveBeenCalledWith("file:///owned-rendition.png", { idempotent: true });
});

test("a codec failure keeps the original usable", async () => {
  native.render.mockRejectedValueOnce(new Error("unsupported codec"));
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///photo.heic", width: 4032, height: 3024 },
  ]);
  expect(selection.files).toHaveLength(1);
  expect(selection.images).toHaveLength(0);
  expect(native.releaseContext).toHaveBeenCalledOnce();
});

test("an immediate manipulator failure also keeps the original usable", async () => {
  native.manipulate.mockImplementationOnce(() => {
    throw new Error("unsupported URI");
  });
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///photo.heic", width: 4032, height: 3024 },
  ]);
  expect(selection.files).toHaveLength(1);
  expect(selection.images).toHaveLength(0);
});

test("oversized files are refused before native decoding or transfer", async () => {
  native.size = 1024 * 1024 * 1024 + 1;
  await expect(
    normalizePickedMediaAssets([{ uri: "file:///photo.heic", width: 4032, height: 3024 }]),
  ).rejects.toThrow("FILE_UPLOAD_TOO_LARGE");
  expect(native.manipulate).not.toHaveBeenCalled();
});

test("exceptional pixel dimensions remain original files without unsafe decoding", async () => {
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///photo.png", width: 30000, height: 30000 },
  ]);
  expect(selection.files).toHaveLength(1);
  expect(selection.images).toHaveLength(0);
  expect(native.manipulate).not.toHaveBeenCalled();
});

test("animated formats stay original files rather than becoming misleading still images", async () => {
  const png = new Uint8Array(61);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(png.buffer).setUint32(8, 13);
  png.set(new TextEncoder().encode("IHDR"), 12);
  new DataView(png.buffer).setUint32(33, 8);
  png.set(new TextEncoder().encode("acTL"), 37);
  png.set(new TextEncoder().encode("IDAT"), 57);
  native.read.mockResolvedValue(png);
  const selection = await normalizePickedMediaAssets([
    { uri: "file:///animation.png", mimeType: "image/png", width: 100, height: 100 },
    { uri: "file:///animation.gif", mimeType: "image/gif", width: 100, height: 100 },
  ]);
  expect(selection.images).toHaveLength(0);
  expect(selection.files).toHaveLength(2);
  expect(native.manipulate).not.toHaveBeenCalled();
});
