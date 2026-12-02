import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createStudioDownloadBridge } from "./bridge";
import { createNativeStudioSaveProducer } from "./native";
import { createStudioDownloadClient } from "../../../app/src/features/app-development/vscode-studio/downloads";
import {
  DOWNLOAD_CHANNEL,
  DOWNLOAD_CHUNK_LIMIT,
  DOWNLOAD_FILE_LIMIT,
  parseDownloadResponse,
  type DownloadResponse,
} from "../../../app/src/features/app-development/vscode-studio/downloads/wire";
import { transferDownload } from "../../../app/src/features/file-previews/file-downloads/transfer/index";
import { transferBuildFile } from "../../../app/src/features/mobile-viewer/client-preview/build-download-transfer";
const identity = { sessionId: "panel", channelId: "epoch", generation: 1 };
const bytes = Uint8Array.from({ length: 32770 }, (_, index) => index % 255);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const file = { name: "release.zip", size: bytes.length, sha256 };
const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  vi.useRealTimers();
  const pending = cleanup.splice(0);
  for (let index = pending.length - 1; index >= 0; index--) await pending[index]();
});
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "amble-studio-download-test-"));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const destination = join(directory, "chosen.zip");
  const listeners = new Set<(message: unknown) => void>();
  const replies: unknown[] = [];
  let trusted = true;
  let connected = true;
  const chooseDestination = vi.fn(async () => destination as string | undefined);
  const producer = createNativeStudioSaveProducer({ chooseDestination });
  const bridge = createStudioDownloadBridge({
    identity,
    isTrusted: () => trusted,
    isConnected: () => connected,
    openSave: producer,
    postMessage(message) {
      replies.push(message);
      for (const listener of Array.from(listeners)) listener(message);
    },
  });
  cleanup.push(() => bridge.dispose());
  const client = createStudioDownloadClient({
    identity,
    postMessage: (message) => {
      bridge.receive(message);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isAvailable: () => connected,
  });
  cleanup.push(async () => client.dispose());
  let counter = 100;
  const call = (body: object) =>
    new Promise<DownloadResponse>((resolve, reject) => {
      const requestId = `request_${++counter}`;
      const listen = (raw: unknown) => {
        const reply = parseDownloadResponse(raw, identity);
        if (reply?.requestId === requestId) {
          listeners.delete(listen);
          resolve(reply);
        }
      };
      listeners.add(listen);
      if (
        !bridge.receive({ ...identity, channel: DOWNLOAD_CHANNEL, version: 1, requestId, ...body })
      ) {
        listeners.delete(listen);
        reject(new Error("rejected"));
      }
    });
  return {
    bridge,
    client,
    call,
    replies,
    directory,
    destination,
    chooseDestination,
    trust: (value: boolean) => {
      trusted = value;
    },
    connect: (value: boolean) => {
      connected = value;
    },
  };
}
test("real build transfer commits exact multi-chunk native bytes with no browser save", async () => {
  const f = await fixture();
  await writeFile(f.destination, "old destination");
  const saved = await f.client.prepareBuildSave({ ...file, name: "output/release.zip" });
  expect(await readFile(f.destination, "utf8")).toBe("old destination");
  const source = {
    releaseId: "release",
    close: vi.fn(async () => {}),
    read: async (fileId: string, offset: number, length: number) => ({
      releaseId: "release",
      fileId,
      offset,
      totalBytes: bytes.length,
      dataBase64: Buffer.from(bytes.slice(offset, offset + length)).toString("base64"),
    }),
  };
  await transferBuildFile(
    source,
    { ...file, fileId: "a".repeat(64) },
    saved.sink,
    new AbortController().signal,
  );
  expect(new Uint8Array(await readFile(f.destination))).toEqual(bytes);
  expect(await readdir(f.directory)).toEqual(["chosen.zip"]);
  expect(f.chooseDestination).toHaveBeenCalledWith("release.zip");
  expect(saved.result).toBe("Saved");
});
test("normal file transfer sink verifies final digest and saves atomically", async () => {
  const f = await fixture();
  const sink = await f.client.prepareFileSave(bytes.length, "source.bin");
  await sink.write(bytes, 0);
  await sink.finish(bytes.length, sha256);
  expect(new Uint8Array(await readFile(f.destination))).toEqual(bytes);
});
test.each(["digest", "offset", "size", "trust"])(
  "%s failure deletes temporary output and preserves existing destination",
  async (kind) => {
    const f = await fixture();
    await writeFile(f.destination, "preserved");
    const opened = await f.call({ kind: "open", file });
    if (opened.kind !== "ok") throw new Error("test fixture open failed");
    const saveId = opened.saveId;
    if (kind === "trust") f.trust(false);
    const written = await f.call({
      kind: "write",
      saveId,
      offset: kind === "offset" ? 1 : 0,
      bytes: Array.from(bytes),
    });
    const result =
      kind === "offset" || kind === "trust"
        ? written
        : await f.call({
            kind: "commit",
            saveId,
            size: kind === "size" ? file.size - 1 : file.size,
            sha256: kind === "digest" ? "0".repeat(64) : sha256,
          });
    expect(result.kind).toBe("error");
    expect(await readFile(f.destination, "utf8")).toBe("preserved");
    expect(await readdir(f.directory)).toEqual(["chosen.zip"]);
  },
);
test("user cancellation is explicit and allocates no artifact", async () => {
  const f = await fixture();
  f.chooseDestination.mockResolvedValue(undefined);
  await expect(f.client.prepareBuildSave(file)).rejects.toThrow("DOWNLOAD_CANCELLED");
  expect(await readdir(f.directory)).toEqual([]);
});
test("abort remains available after disconnection and removes partial files", async () => {
  const f = await fixture();
  const sink = await f.client.prepareFileSave(file.size, file.name);
  await sink.write(bytes, 0);
  f.connect(false);
  await sink.abort();
  expect(await readdir(f.directory)).toEqual([]);
});
test("bridge disposal cancels a late dialog without creating a file or reply", async () => {
  const f = await fixture();
  let finish!: (path: string) => void;
  f.chooseDestination.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.client.prepareBuildSave(file);
  const rejected = expect(pending).rejects.toThrow("DOWNLOAD_CANCELLED");
  await f.bridge.dispose();
  f.client.dispose();
  finish(f.destination);
  await rejected;
  await vi.waitFor(() => expect(f.replies).toHaveLength(0));
  expect(await readdir(f.directory)).toEqual([]);
});
test("foreign, stale, replay, arbitrary-path and oversized frames are rejected before dialog", async () => {
  const f = await fixture();
  const raw = {
    ...identity,
    channel: DOWNLOAD_CHANNEL,
    version: 1,
    requestId: "request_1",
    kind: "open",
    file,
  };
  for (const modified of [
    { sessionId: "other" },
    { generation: 0 },
    { url: "https://example.invalid" },
    { kind: "execute" },
    { file: { ...file, name: "../escape" } },
    { file: { ...file, size: DOWNLOAD_FILE_LIMIT + 1 } },
  ])
    expect(f.bridge.receive({ ...raw, ...modified })).toBe(false);
  expect(f.chooseDestination).not.toHaveBeenCalled();
  await f.call({ kind: "open", file });
  expect(f.bridge.receive(raw)).toBe(false);
  expect(
    f.bridge.receive({
      ...raw,
      requestId: "request_102",
      kind: "write",
      saveId: "save_1",
      offset: 0,
      bytes: Array(DOWNLOAD_CHUNK_LIMIT + 1).fill(1),
    }),
  ).toBe(false);
});
test("two native saves bound resource use; third open is denied", async () => {
  const f = await fixture();
  await f.call({ kind: "open", file });
  await f.call({ kind: "open", file });
  expect(await f.call({ kind: "open", file })).toMatchObject({
    kind: "error",
    code: "DOWNLOAD_LIMIT",
  });
  expect(f.chooseDestination).toHaveBeenCalledTimes(2);
});

test("the existing authenticated file-download owner uses the real native save sink", async () => {
  const f = await fixture();
  const content = Buffer.alloc(192 * 1024, 123);
  const digest = createHash("sha256").update(content).digest("hex");
  const fileDownload = vi.fn(async (command: { action: string; token?: string }) => {
    if (command.action === "open")
      return {
        status: "opened",
        transferId: "source",
        size: content.length,
        fileName: "source.ts",
      };
    if (command.action === "close") return { status: "closed" };
    return {
      status: "chunk",
      transferId: "source",
      offset: 0,
      data: content.toString("base64"),
      sha256: digest,
    };
  });
  await transferDownload({
    client: { supportsFileDownloads: () => true, fileDownload },
    token: "existing-owner-private-token",
    signal: new AbortController().signal,
    prepare: f.client.prepareFileSave,
    progress: () => {},
  });
  expect(await readFile(f.destination)).toEqual(content);
  expect(JSON.stringify(f.replies)).not.toContain("existing-owner-private-token");
});
test("a native save idle timeout removes uncommitted bytes", async () => {
  vi.useFakeTimers();
  const f = await fixture();
  await f.client.prepareFileSave(file.size, file.name);
  await vi.advanceTimersByTimeAsync(30001);
  vi.useRealTimers();
  await vi.waitFor(async () => expect(await readdir(f.directory)).toEqual([]));
});
test("loss of trust during native chooser does not create an artifact", async () => {
  const f = await fixture();
  let finish!: (path: string) => void;
  f.chooseDestination.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.client.prepareBuildSave(file);
  const denied = expect(pending).rejects.toThrow("DOWNLOAD_DENIED");
  f.trust(false);
  finish(f.destination);
  await denied;
  expect(await readdir(f.directory)).toEqual([]);
});

test("empty workspace files commit a real empty native file", async () => {
  const f = await fixture();
  const sink = await f.client.prepareFileSave(0, "empty.txt");
  await sink.write(new Uint8Array(), 0);
  await sink.finish(0, createHash("sha256").update("").digest("hex"));
  expect((await readFile(f.destination)).length).toBe(0);
});

test("commit acknowledgement waits for the native producer's commit", async () => {
  let finishCommit!: () => void;
  const pendingCommit = new Promise<void>((resolve) => {
    finishCommit = resolve;
  });
  const replies: DownloadResponse[] = [];
  const commit = vi.fn(() => pendingCommit);
  const bridge = createStudioDownloadBridge({
    identity,
    isTrusted: () => true,
    isConnected: () => true,
    openSave: async () => ({ write: async () => {}, commit, abort: async () => {} }),
    postMessage: (message) => replies.push(message),
  });
  cleanup.push(() => bridge.dispose());
  const envelope = { ...identity, channel: DOWNLOAD_CHANNEL, version: 1 };
  bridge.receive({
    ...envelope,
    requestId: "request_1",
    kind: "open",
    file: { name: "empty", size: 0 },
  });
  await vi.waitFor(() => expect(replies).toHaveLength(1));
  bridge.receive({
    ...envelope,
    requestId: "request_2",
    kind: "commit",
    saveId: "save_1",
    size: 0,
    sha256: createHash("sha256").update("").digest("hex"),
  });
  expect(commit).toHaveBeenCalledTimes(1);
  expect(replies).toHaveLength(1);
  finishCommit();
  await vi.waitFor(() => expect(replies).toHaveLength(2));
  expect(replies[1]).toMatchObject({ requestId: "request_2", kind: "ok" });
});

test("abort retires a busy write and prevents late write acknowledgement or commit", async () => {
  let finishWrite!: () => void;
  const pendingWrite = new Promise<void>((resolve) => {
    finishWrite = resolve;
  });
  const replies: DownloadResponse[] = [];
  const abort = vi.fn(async () => {});
  const commit = vi.fn(async () => {});
  const bridge = createStudioDownloadBridge({
    identity,
    isTrusted: () => true,
    isConnected: () => true,
    openSave: async () => ({ write: () => pendingWrite, commit, abort }),
    postMessage: (message) => replies.push(message),
  });
  cleanup.push(() => bridge.dispose());
  const envelope = { ...identity, channel: DOWNLOAD_CHANNEL, version: 1 };
  bridge.receive({
    ...envelope,
    requestId: "request_1",
    kind: "open",
    file: { name: "partial", size: 1 },
  });
  await vi.waitFor(() => expect(replies).toHaveLength(1));
  bridge.receive({
    ...envelope,
    requestId: "request_2",
    kind: "write",
    saveId: "save_1",
    offset: 0,
    bytes: [7],
  });
  bridge.receive({ ...envelope, requestId: "request_3", kind: "abort", saveId: "save_1" });
  expect(abort).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(replies).toHaveLength(2));
  expect(replies[1]).toMatchObject({ requestId: "request_3", kind: "ok" });
  finishWrite();
  await vi.waitFor(() => expect(replies).toHaveLength(3));
  expect(replies[2]).toMatchObject({
    requestId: "request_2",
    kind: "error",
    code: "DOWNLOAD_DENIED",
  });
  bridge.receive({
    ...envelope,
    requestId: "request_4",
    kind: "commit",
    saveId: "save_1",
    size: 1,
    sha256,
  });
  expect(replies[3]).toMatchObject({
    requestId: "request_4",
    kind: "error",
    code: "DOWNLOAD_DENIED",
  });
  expect(commit).not.toHaveBeenCalled();
});
