import { beforeEach, expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({
  releaseImage: vi.fn(),
  releaseContext: vi.fn(),
  remove: vi.fn(),
  resize: vi.fn(),
  save: vi.fn(),
  render: vi.fn(),
  manipulate: vi.fn(),
}));
vi.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: native.manipulate },
  SaveFormat: { PNG: "png" },
}));
vi.mock("expo-file-system/legacy", () => ({ deleteAsync: native.remove }));
import { sanitizeImageForSend } from "./image-sanitizer.native";
import { MAX_IMAGE_BYTES } from "./image-preparation";
beforeEach(() => {
  vi.clearAllMocks();
  native.save.mockResolvedValue({ uri: "file:///owned-output.png", base64: "encoded" });
  native.render.mockResolvedValue({
    width: 2,
    height: 3,
    saveAsync: native.save,
    release: native.releaseImage,
  });
  native.manipulate.mockReturnValue({
    renderAsync: native.render,
    resize: native.resize,
    release: native.releaseContext,
  });
});
it("reencodes JPEG too and releases native handles and only its generated output", async () => {
  await expect(
    sanitizeImageForSend({
      data: "/9j/wAALCAADAAIBARE A/9k=".replace(/ /g, ""),
      mimeType: "image/jpeg",
    }),
  ).resolves.toEqual({ data: "encoded", mimeType: "image/png" });
  expect(native.save).toHaveBeenCalledWith({ format: "png", base64: true });
  expect(native.releaseImage).toHaveBeenCalledOnce();
  expect(native.releaseContext).toHaveBeenCalledOnce();
  expect(native.remove).toHaveBeenCalledWith("file:///owned-output.png", { idempotent: true });
});
it("fails safely on decoder failure without disposing a user file", async () => {
  native.render.mockRejectedValueOnce(new Error("secret source path"));
  await expect(
    sanitizeImageForSend({
      data: "/9j/wAALCAADAAIBARE A/9k=".replace(/ /g, ""),
      mimeType: "image/jpeg",
    }),
  ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
  expect(native.releaseContext).toHaveBeenCalledOnce();
  expect(native.remove).not.toHaveBeenCalled();
});

it("does not invoke the native decoder for oversized JPEG dimensions", async () => {
  const data = btoa(
    String.fromCharCode(255, 216, 255, 192, 0, 11, 8, 255, 255, 255, 255, 1, 1, 17, 0, 255, 217),
  );
  await expect(sanitizeImageForSend({ data, mimeType: "image/jpeg" })).rejects.toThrow(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED",
  );
  expect(native.manipulate).not.toHaveBeenCalled();
});
it("fails safely when every rendition is still too large", async () => {
  native.save.mockResolvedValue({
    uri: "file:///oversized.png",
    base64: "x".repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4),
  });
  await expect(
    sanitizeImageForSend({ data: "/9j/wAALCAADAAIBAREA/9k=", mimeType: "image/jpeg" }),
  ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
  expect(native.save).toHaveBeenCalledTimes(6);
  expect(native.remove).toHaveBeenCalledWith("file:///oversized.png", { idempotent: true });
});
it("downscales an oversized rendition until it fits instead of failing the send", async () => {
  native.save
    .mockResolvedValueOnce({
      uri: "file:///too-large.png",
      base64: "x".repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4),
    })
    .mockResolvedValueOnce({ uri: "file:///fits.png", base64: "fitted" });
  await expect(
    sanitizeImageForSend({ data: "/9j/wAALCAADAAIBAREA/9k=", mimeType: "image/jpeg" }),
  ).resolves.toEqual({ data: "fitted", mimeType: "image/png" });
  expect(native.resize).toHaveBeenCalledWith({ width: 1, height: 1 });
  expect(native.remove).toHaveBeenCalledWith("file:///too-large.png", { idempotent: true });
  expect(native.remove).toHaveBeenCalledWith("file:///fits.png", { idempotent: true });
});

it("shrinks a 24 MP photo instead of refusing it", async () => {
  native.render.mockResolvedValueOnce({
    width: 6000,
    height: 4000,
    saveAsync: native.save,
    release: native.releaseImage,
  });
  const data = btoa(
    String.fromCharCode(255, 216, 255, 192, 0, 11, 8, 15, 160, 23, 112, 1, 1, 17, 0, 255, 217),
  );
  await expect(sanitizeImageForSend({ data, mimeType: "image/jpeg" })).resolves.toEqual({
    data: "encoded",
    mimeType: "image/png",
  });
  expect(native.resize).toHaveBeenCalledWith({ width: 2000, height: 1333 });
});
