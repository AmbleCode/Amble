import { afterEach, expect, test, vi } from "vitest";
import { createStudioDownloadClient, installStudioBuildSavePort } from "./index";
import { DOWNLOAD_CHANNEL, parseDownloadRequest, validDescriptor } from "./wire";
import { prepareBuildSave } from "../../../mobile-viewer/client-preview/build-download-transfer";
const identity = { sessionId: "panel", channelId: "epoch", generation: 1 };
const file = { name: "output.zip", size: 3, sha256: "0".repeat(64) };
const closes: Array<() => void> = [];
test("save names retain the complete control-character and separator denial boundary", () => {
  for (let code = 0; code < 32; code++) {
    expect(validDescriptor({ name: `file${String.fromCharCode(code)}.txt`, size: 0 })).toBe(false);
  }
  for (const name of ["directory/file.txt", "directory\\file.txt", "C:file.txt", ".", ".."]) {
    expect(validDescriptor({ name, size: 0 })).toBe(false);
  }
  expect(validDescriptor({ name: "résumé (draft).txt", size: 0 })).toBe(true);
});
afterEach(() => {
  for (const close of closes.splice(0).toReversed()) close();
  vi.useRealTimers();
});
function fixture(automatic = true) {
  let receive: (message: unknown) => void = () => {};
  let available = true;
  const postMessage = vi.fn((message: unknown) => {
    const request = message as { kind: string; requestId: string };
    if (automatic)
      receive({
        ...identity,
        channel: DOWNLOAD_CHANNEL,
        version: 1,
        requestId: request.requestId,
        kind: "ok",
        ...(request.kind === "open" ? { saveId: "save_1" } : {}),
      });
  });
  const client = createStudioDownloadClient({
    identity,
    postMessage,
    subscribe: (listener) => {
      receive = listener;
      return () => {
        receive = () => {};
      };
    },
    isAvailable: () => available,
    timeoutMs: 20,
  });
  closes.push(client.dispose);
  return {
    client,
    postMessage,
    receive: (message: unknown) => receive(message),
    disable: () => {
      available = false;
    },
  };
}
test("disconnected Studio save registration denies instead of falling through to browser anchors", async () => {
  const retire = installStudioBuildSavePort(() => null);
  closes.push(retire);
  await expect(prepareBuildSave({ ...file, fileId: "a".repeat(64) })).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
});
test("byte/offset bounds deny before crossing the public bridge", async () => {
  const f = fixture();
  const sink = await f.client.prepareFileSave(3, "source.ts");
  await expect(sink.write(new Uint8Array(192 * 1024 + 1), 0)).rejects.toThrow("DOWNLOAD_LIMIT");
  await expect(sink.write(new Uint8Array([1]), 2)).rejects.toThrow("DOWNLOAD_LIMIT");
  expect(f.postMessage).toHaveBeenCalledTimes(1);
  f.disable();
  await expect(sink.write(new Uint8Array([1]), 0)).rejects.toThrow("DOWNLOAD_DENIED");
  await sink.abort();
  expect(f.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "abort" }));
});
test("foreign responses do not resolve requests and late opens are explicitly retired", async () => {
  vi.useFakeTimers();
  const f = fixture(false);
  const waiting = f.client.prepareFileSave(3, "source.ts");
  const rejected = expect(waiting).rejects.toThrow("DOWNLOAD_SAVE_FAILED");
  f.receive({
    ...identity,
    generation: 0,
    channel: DOWNLOAD_CHANNEL,
    version: 1,
    requestId: "request_1",
    kind: "ok",
    saveId: "save_1",
  });
  await vi.advanceTimersByTimeAsync(21);
  await rejected;
  f.receive({
    ...identity,
    channel: DOWNLOAD_CHANNEL,
    version: 1,
    requestId: "request_1",
    kind: "ok",
    saveId: "save_1",
  });
  expect(f.postMessage).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: "abort", saveId: "save_1" }),
  );
});
test("pending request count stays bounded and final disposal rejects all waits", async () => {
  const f = fixture(false);
  const attempts = Array.from({ length: 9 }, () => f.client.prepareFileSave(3, "source.ts"));
  const settled = Promise.allSettled(attempts);
  expect(f.postMessage).toHaveBeenCalledTimes(8);
  f.client.dispose();
  const results = await settled;
  expect(results.every((result) => result.status === "rejected")).toBe(true);
  expect((results[8] as PromiseRejectedResult).reason.message).toBe("DOWNLOAD_LIMIT");
});
test.each([-1, 256, 0.5, NaN])("invalid byte %s and forbidden read fields are rejected", (byte) => {
  const frame = {
    ...identity,
    channel: DOWNLOAD_CHANNEL,
    version: 1,
    requestId: "request_1",
    kind: "write",
    saveId: "save_1",
    offset: 0,
    bytes: [byte],
  };
  expect(parseDownloadRequest(frame, identity)).toBe(null);
  expect(parseDownloadRequest({ ...frame, bytes: [1], path: "private-file" }, identity)).toBe(null);
});

test("duplicate opened acknowledgements do not cancel the active save", async () => {
  const f = fixture(false);
  const pending = f.client.prepareFileSave(3, "source.ts");
  const opened = {
    ...identity,
    channel: DOWNLOAD_CHANNEL,
    version: 1,
    requestId: "request_1",
    kind: "ok",
    saveId: "save_1",
  };
  f.receive(opened);
  f.receive(opened);
  await pending;
  expect(f.postMessage).toHaveBeenCalledTimes(1);
});
