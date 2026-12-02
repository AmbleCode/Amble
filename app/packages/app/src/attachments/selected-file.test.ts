import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertSelectedFileSize,
  readDesktopFileBytes,
  SelectedFileTooLargeError,
  selectedDesktopFile,
} from "./selected-file";
import { collectRetainedAttachmentIds } from "./gc-retention";
import { __setAttachmentStoreForTests } from "./store";
import type { AttachmentMetadata } from "./types";
const transport = vi.hoisted(() => ({ copy: vi.fn(), read: vi.fn(), remove: vi.fn() }));
vi.mock("@/desktop/attachments/desktop-file-commands", () => ({
  copyDesktopAttachmentFile: transport.copy,
  deleteDesktopAttachmentFile: transport.remove,
}));
vi.mock("@/desktop/attachments/desktop-preview-url", () => ({
  readDesktopFileBase64: transport.read,
}));

beforeEach(() => {
  vi.clearAllMocks();
  transport.copy.mockResolvedValue({ path: "/managed/file", byteSize: 4 });
  transport.read.mockResolvedValue("Y2hhdA==");
  transport.remove.mockResolvedValue(true);
});
describe("selected file byte bounds", () => {
  it("retains an upload copy against GC until its stream is disposed", async () => {
    let id = "";
    __setAttachmentStoreForTests({
      storageType: "desktop-file",
      save: async (input) => {
        id = input.id!;
        expect(collectRetainedAttachmentIds()).toContain(id);
        expect(input.maxBytes).toBe(1024 * 1024 * 1024);
        return {
          id,
          storageType: "desktop-file",
          storageKey: "/managed/upload",
          byteSize: 800 * 1024 * 1024,
          mimeType: "video/quicktime",
          createdAt: 1,
        } as AttachmentMetadata;
      },
      encodeBase64: vi.fn(),
      readBytes: vi.fn(),
      resolvePreviewUrl: vi.fn(),
      delete: vi.fn(),
      garbageCollect: vi.fn(),
    });
    try {
      const source = await selectedDesktopFile(
        "/selected/video.mov",
        "video.mov",
        "video/quicktime",
      ).open!();
      expect(source.size).toBe(800 * 1024 * 1024);
      expect(collectRetainedAttachmentIds()).toContain(id);
      await source.dispose?.();
      expect(collectRetainedAttachmentIds()).not.toContain(id);
      expect(transport.remove).toHaveBeenCalledWith({ path: "/managed/upload" });
    } finally {
      __setAttachmentStoreForTests(null);
    }
  });
  it("denies oversized managed desktop copies before reading base64 into the renderer", async () => {
    transport.copy.mockResolvedValue({ path: "/managed/file", byteSize: 5 });
    await expect(readDesktopFileBytes("/selected/export.zip", 4)).rejects.toBeInstanceOf(
      SelectedFileTooLargeError,
    );
    expect(transport.read).not.toHaveBeenCalled();
    expect(transport.remove).toHaveBeenCalledWith({ path: "/managed/file" });
  });
  it("preserves default unbounded attachment behavior and reads files within an explicit limit", async () => {
    expect(await readDesktopFileBytes("/selected/file")).toEqual(
      new Uint8Array([99, 104, 97, 116]),
    );
    expect(transport.remove).not.toHaveBeenCalled();
    expect(await readDesktopFileBytes("/selected/file", 4)).toEqual(
      new Uint8Array([99, 104, 97, 116]),
    );
    expect(transport.remove).toHaveBeenCalledWith({ path: "/managed/file" });
  });
  it("checks actual returned bytes when the managed metadata understates size", async () => {
    transport.copy.mockResolvedValue({ path: "/managed/file", byteSize: 2 });
    await expect(readDesktopFileBytes("/selected/file", 3)).rejects.toBeInstanceOf(
      SelectedFileTooLargeError,
    );
  });
  it("shares the same pre-read denial for browser/native known sizes", () => {
    expect(() => assertSelectedFileSize(5, 4)).toThrow(SelectedFileTooLargeError);
    expect(() => assertSelectedFileSize(5)).not.toThrow();
    expect(() => assertSelectedFileSize(4, 4)).not.toThrow();
  });
  it("removes its own transient desktop copy after a reader failure", async () => {
    transport.read.mockRejectedValueOnce(new Error("Read failed"));
    await expect(readDesktopFileBytes("/selected/file", 4)).rejects.toThrow("Read failed");
    expect(transport.remove).toHaveBeenCalledWith({ path: "/managed/file" });
  });
});
