import { beforeEach, expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({
  releaseImage: vi.fn(),
  releaseContext: vi.fn(),
  remove: vi.fn(),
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
beforeEach(() => {
  vi.clearAllMocks();
  native.save.mockResolvedValue({ uri: "file:///owned-output.png", base64: "encoded" });
  native.render.mockResolvedValue({
    width: 2,
    height: 3,
    saveAsync: native.save,
    release: native.releaseImage,
  });
  native.manipulate.mockReturnValue({ renderAsync: native.render, release: native.releaseContext });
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
it("cleans generated output when encoded output is too large", async () => {
  native.save.mockResolvedValueOnce({
    uri: "file:///owned-output.png",
    base64: "x".repeat(8 * 1024 * 1024 + 4),
  });
  await expect(
    sanitizeImageForSend({ data: "/9j/wAALCAADAAIBAREA/9k=", mimeType: "image/jpeg" }),
  ).rejects.toThrow("IMAGE_ATTACHMENT_PREPARATION_FAILED");
  expect(native.remove).toHaveBeenCalledWith("file:///owned-output.png", { idempotent: true });
});
