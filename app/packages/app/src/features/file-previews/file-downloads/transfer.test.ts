import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import NativeAbortController from "abort-controller/dist/abort-controller";
import { transferDownload, type DownloadSink } from "./transfer";

beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));
afterEach(() => vi.unstubAllGlobals());

test("React Native can save verified bytes without AbortSignal.throwIfAborted", async () => {
  const controller = new AbortController();
  expect(controller.signal.throwIfAborted).toBeUndefined();
  const sink: DownloadSink = {
    write: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  const digest = createHash("sha256").update("abc").digest("hex");
  const fileDownload = vi.fn(async (command) => {
    if (command.action === "open")
      return { status: "opened", transferId: "native", fileName: "clip.mp4", size: 3 };
    if (command.action === "close") return { status: "closed" };
    return { status: "chunk", transferId: "native", offset: 0, data: "YWJj", sha256: digest };
  });
  await transferDownload({
    client: { supportsFileDownloads: () => true, fileDownload },
    token: "once",
    signal: controller.signal,
    prepare: async () => sink,
    progress: vi.fn(),
  });
  expect(sink.write).toHaveBeenCalledWith(new Uint8Array([97, 98, 99]), 0);
  expect(sink.finish).toHaveBeenCalledWith(3, digest);
  expect(sink.abort).not.toHaveBeenCalled();
});

test("React Native cancellation before open dispatches no request or save", async () => {
  const controller = new AbortController();
  controller.abort();
  const fileDownload = vi.fn();
  const prepare = vi.fn();
  await expect(
    transferDownload({
      client: { supportsFileDownloads: () => true, fileDownload },
      token: "once",
      signal: controller.signal,
      prepare,
      progress: vi.fn(),
    }),
  ).rejects.toThrow("DOWNLOAD_CANCELLED");
  expect(fileDownload).not.toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
});

test.each(["digest", "truncated", "offset", "identity", "denied", "disconnect", "disk", "cancel"])(
  "%s failure aborts the partial save and never completes",
  async (failure) => {
    const controller = new AbortController();
    const sink: DownloadSink = {
      write: vi.fn(async () => {
        if (failure === "disk") throw new Error("disk full");
      }),
      finish: vi.fn(async () => {}),
      abort: vi.fn(async () => {}),
    };
    const fileDownload = vi.fn(async (command) => {
      if (command.action === "open")
        return { status: "opened", transferId: "one", fileName: "archive.zip", size: 3 };
      if (command.action === "close") return { status: "closed" };
      if (failure === "disconnect") throw new Error("Connection closed");
      if (failure === "denied") return { status: "error", code: "DOWNLOAD_DENIED" };
      if (failure === "cancel") controller.abort();
      return {
        status: "chunk",
        transferId: failure === "identity" ? "other" : "one",
        offset: failure === "offset" ? 1 : 0,
        data: Buffer.from(failure === "truncated" ? "ab" : "abc").toString("base64"),
        sha256:
          failure === "digest" ? "0".repeat(64) : createHash("sha256").update("abc").digest("hex"),
      };
    });
    await expect(
      transferDownload({
        client: { supportsFileDownloads: () => true, fileDownload },
        token: "token",
        signal: controller.signal,
        prepare: async () => sink,
        progress: vi.fn(),
      }),
    ).rejects.toThrow();
    expect(sink.finish).not.toHaveBeenCalled();
    expect(sink.abort).toHaveBeenCalled();
    expect(fileDownload).toHaveBeenCalledWith({ action: "close", transferId: "one" });
  },
);

test.each(["open", "read"])("cancels a stalled %s and retires a late response", async (stalled) => {
  const controller = new AbortController();
  let reply!: (value: unknown) => void;
  const pending = new Promise((resolve) => {
    reply = resolve;
  });
  const sink: DownloadSink = {
    write: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  const opened = { status: "opened", transferId: "one", fileName: "file.zip", size: 3 };
  const fileDownload = vi.fn(async (command) => {
    if (command.action === stalled) return pending;
    return command.action === "open" ? opened : { status: "closed" };
  });
  const transfer = transferDownload({
    client: { supportsFileDownloads: () => true, fileDownload },
    token: "token",
    signal: controller.signal,
    prepare: async () => sink,
    progress: vi.fn(),
  });
  await vi.waitFor(() =>
    expect(fileDownload.mock.calls.some(([c]) => c.action === stalled)).toBe(true),
  );
  const rejected = expect(transfer).rejects.toThrow("DOWNLOAD_CANCELLED");
  controller.abort();
  await rejected;
  reply(
    stalled === "open"
      ? opened
      : {
          status: "chunk",
          transferId: "one",
          offset: 0,
          data: "YWJj",
          sha256: createHash("sha256").update("abc").digest("hex"),
        },
  );
  await vi.waitFor(() =>
    expect(fileDownload).toHaveBeenCalledWith({ action: "close", transferId: "one" }),
  );
  expect(sink.write).not.toHaveBeenCalled();
  expect(sink.finish).not.toHaveBeenCalled();
});
