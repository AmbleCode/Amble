import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import NativeAbortController from "abort-controller/dist/abort-controller";
import { loadConnectionVideoSource } from "./buffered-source";
import type { FileDownloadCommand, FileDownloadResult } from "@getpaseo/protocol/file-download";

beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));
afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const bytes = Buffer.from("a video from an older encrypted LAN host");
  const fileDownload = vi.fn(async (command: FileDownloadCommand): Promise<FileDownloadResult> => {
    if (command.action === "open")
      return { status: "opened", transferId: "legacy", fileName: "clip.mp4", size: bytes.length };
    if (command.action === "close") return { status: "closed" };
    return {
      status: "chunk",
      transferId: "legacy",
      offset: command.offset,
      data: bytes.toString("base64"),
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  });
  const abort = new AbortController();
  let allowed = true;
  return {
    bytes,
    fileDownload,
    abort,
    revoke: () => {
      allowed = false;
    },
    open: () =>
      loadConnectionVideoSource({
        client: { supportsFileDownloads: () => true, fileDownload },
        token: "single-use",
        mimeType: "video/mp4",
        signal: abort.signal,
        allowed: () => allowed,
      }),
  };
}

test("an older LAN host uses one verified sequential transfer, then supports seeking", async () => {
  const f = fixture();
  const source = await f.open();
  expect(f.fileDownload).toHaveBeenNthCalledWith(1, { action: "open", token: "single-use" });
  expect(f.fileDownload).toHaveBeenNthCalledWith(2, {
    action: "read",
    transferId: "legacy",
    offset: 0,
  });
  expect(f.fileDownload).toHaveBeenLastCalledWith({ action: "close", transferId: "legacy" });
  expect(await source.read(20, 5)).toEqual(new Uint8Array(f.bytes.subarray(20, 25)));
  expect(await source.read(0, 2)).toEqual(new Uint8Array(f.bytes.subarray(0, 2)));
  source.close();
  await expect(source.read(0, 1)).rejects.toThrow("DOWNLOAD_DENIED");
});

test("a remote route cannot start the legacy transfer", async () => {
  const f = fixture();
  f.revoke();
  await expect(f.open()).rejects.toThrow("DOWNLOAD_DENIED");
  expect(f.fileDownload).not.toHaveBeenCalled();
});

test("a route change or disconnect retires buffered playback", async () => {
  const f = fixture();
  const source = await f.open();
  f.revoke();
  await expect(source.read(0, 1)).rejects.toThrow("DOWNLOAD_DENIED");
  const other = fixture();
  const disconnected = await other.open();
  other.abort.abort();
  await expect(disconnected.read(0, 1)).rejects.toThrow();
  source.close();
  disconnected.close();
});

test("corrupted legacy transfers never become playable sources", async () => {
  const f = fixture();
  const original = f.fileDownload.getMockImplementation()!;
  f.fileDownload.mockImplementation(async (command) => {
    const result = await original(command);
    return result.status === "chunk" ? { ...result, sha256: "0".repeat(64) } : result;
  });
  await expect(f.open()).rejects.toThrow("DOWNLOAD_INTEGRITY_FAILED");
  expect(f.fileDownload).toHaveBeenLastCalledWith({ action: "close", transferId: "legacy" });
});
