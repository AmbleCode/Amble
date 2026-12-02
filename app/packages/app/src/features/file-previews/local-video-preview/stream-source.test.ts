import { afterEach, beforeEach, expect, test, vi } from "vitest";
import NativeAbortController from "abort-controller/dist/abort-controller";
import { openVideoStreamSource } from "./stream-source";

beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function fixture() {
  const abort = new AbortController();
  let allowed = true;
  const request = vi.fn(async (command) => {
    if (command.action === "open")
      return {
        status: "opened",
        transferId: "media",
        size: 10,
        mimeType: "video/mp4",
        fileName: "clip.mp4",
      };
    if (command.action === "close") return { status: "closed" };
    return {
      status: "chunk",
      transferId: "media",
      offset: command.offset,
      data: Buffer.alloc(command.length).toString("base64"),
    };
  });
  return {
    abort,
    request,
    revoke: () => {
      allowed = false;
    },
    open: () =>
      openVideoStreamSource({
        request: request as never,
        token: "once",
        signal: abort.signal,
        allowed: () => allowed,
      }),
  };
}
test("opening reads no content; seek reads are small, serialized and cancelled on close", async () => {
  const f = fixture();
  expect(f.abort.signal.throwIfAborted).toBeUndefined();
  const source = await f.open();
  expect(f.request).toHaveBeenCalledTimes(1);
  await Promise.all([source.read(8, 2), source.read(0, 1)]);
  expect(f.request.mock.calls.slice(1).map(([c]) => c.offset)).toEqual([8, 0]);
  f.abort.abort();
  await expect(source.read(0, 1)).rejects.toThrow();
  expect(f.request).toHaveBeenLastCalledWith({ action: "close", transferId: "media" });
});

test("React Native cancellation before opening cannot redeem a video token", async () => {
  const f = fixture();
  f.abort.abort();
  await expect(f.open()).rejects.toThrow("DOWNLOAD_CANCELLED");
  expect(f.request).not.toHaveBeenCalled();
});
test("route loss denies reads and paused sessions stop their heartbeat", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const source = await f.open();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(f.request).toHaveBeenLastCalledWith({
    action: "read",
    transferId: "media",
    offset: 0,
    length: 0,
  });
  f.revoke();
  await expect(source.read(0, 1)).rejects.toThrow("DOWNLOAD_DENIED");
  const calls = f.request.mock.calls.length;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(f.request).toHaveBeenCalledTimes(calls);
});
test("a cancelled late open closes the remote source", async () => {
  const f = fixture();
  const opening = f.open();
  f.abort.abort();
  await expect(opening).rejects.toThrow();
  expect(f.request).toHaveBeenLastCalledWith({ action: "close", transferId: "media" });
});
