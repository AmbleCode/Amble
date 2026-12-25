import { expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  transferBuildFile,
  BUILD_BLOB_LIMIT,
  prepareBuildSave,
  installBuildSaveAdapter,
} from "./build-download-transfer";
import { openBuildDownloadSession } from "./build-download-session";
const fileId = "a".repeat(64);
const bytes = new Uint8Array(32770).map((_, i) => i % 255);
const file = {
  fileId,
  name: "app.zip",
  size: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
};
function fixture() {
  const received: number[] = [];
  const source = {
    releaseId: "r",
    close: vi.fn(async () => undefined),
    read: vi.fn(async (_id, offset, length) => ({
      fileId,
      releaseId: "r",
      offset,
      totalBytes: bytes.length,
      dataBase64: Buffer.from(bytes.slice(offset, offset + length)).toString("base64"),
    })),
  };
  const sink = {
    write: vi.fn(async (chunk: Uint8Array) => {
      received.push(...chunk);
    }),
    close: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  return { source, sink, received };
}
test("actual multi-chunk bytes match and commit only after hash validation", async () => {
  const f = fixture();
  await transferBuildFile(f.source, file, f.sink, new AbortController().signal);
  expect(new Uint8Array(f.received)).toEqual(bytes);
  expect(f.source.read.mock.calls.map((call) => call.slice(1))).toEqual([
    [0, 32768],
    [32768, 2],
  ]);
  expect(f.sink.close).toHaveBeenCalledOnce();
  expect(f.sink.abort).not.toHaveBeenCalled();
});
test.each(["hash", "release", "offset", "cancel", "revoke"])(
  "%s refuses partial output",
  async (kind) => {
    const f = fixture();
    const abort = new AbortController();
    if (kind === "release" || kind === "offset")
      f.source.read.mockImplementation(async () => ({
        fileId,
        releaseId: kind === "release" ? "other" : "r",
        offset: 99,
        totalBytes: bytes.length,
        dataBase64: Buffer.from(bytes.slice(0, 32768)).toString("base64"),
      }));
    if (kind === "cancel")
      f.sink.write.mockImplementation(async () => {
        abort.abort();
      });
    if (kind === "revoke") f.source.read.mockRejectedValue(new Error("PREVIEW_ACCESS_REVOKED"));
    await expect(
      transferBuildFile(
        f.source,
        kind === "hash" ? { ...file, sha256: "0".repeat(64) } : file,
        f.sink,
        abort.signal,
      ),
    ).rejects.toThrow();
    expect(f.sink.close).not.toHaveBeenCalled();
    expect(f.sink.abort).toHaveBeenCalled();
    expect(f.source.close).toHaveBeenCalled();
  },
);
test("manifest pages pin exact lease/release and never accept wrong advancement", async () => {
  const calls: unknown[] = [];
  const request = async (input: unknown) => {
    calls.push(input);
    const frame = input as { type: string; pageOffset?: number };
    if (frame.type === "amble.preview.open")
      return { token: "lease", expiresAt: Date.now() + 60000 };
    if (frame.type === "amble.preview.close") return {};
    return frame.pageOffset === 0
      ? { releaseId: "r", files: [file], nextOffset: 1 }
      : { releaseId: "r", files: [{ ...file, fileId: "b".repeat(64) }] };
  };
  const session = await openBuildDownloadSession(request, "credential");
  expect(session.files).toHaveLength(2);
  expect(calls[1]).toMatchObject({ credential: "credential", token: "lease", pageSize: 32 });
  await session.close();
  await expect(
    openBuildDownloadSession(
      async (input) =>
        (input as { type: string }).type === "amble.preview.open"
          ? { token: "t", expiresAt: Date.now() + 10000 }
          : { releaseId: "r", files: [file], nextOffset: 9 },
      "c",
    ),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});
test("fallback limit is bounded and server environments have no save adapter", async () => {
  expect(BUILD_BLOB_LIMIT).toBe(16 * 1024 * 1024);
  await expect(prepareBuildSave(file)).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
});

test("real platform save adapter precedes browser fallback and retires only its own registration", async () => {
  const first = fixture();
  const second = fixture();
  const retireFirst = installBuildSaveAdapter(async () => ({ sink: first.sink, result: "Saved" }));
  const retireSecond = installBuildSaveAdapter(async () => ({
    sink: second.sink,
    result: "Saved",
  }));
  try {
    retireFirst();
    const save = await prepareBuildSave(file);
    expect(save.sink).toBe(second.sink);
    await transferBuildFile(second.source, file, save.sink, new AbortController().signal);
    expect(second.sink.close).toHaveBeenCalledOnce();
    expect(first.sink.close).not.toHaveBeenCalled();
  } finally {
    retireSecond();
  }
  await expect(prepareBuildSave(file)).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
});
test("manifest accepts the host's 1 GiB aggregate and rejects larger releases without allocating bytes", async () => {
  const files = ["a", "b"].map((id) => ({
    fileId: id.repeat(64),
    name: file.name,
    sha256: file.sha256,
    size: 512 * 1024 * 1024,
  }));
  const request = async (input: unknown) => {
    const frame = input as { type: string };
    if (frame.type === "amble.preview.open")
      return { token: "lease", expiresAt: Date.now() + 60000 };
    if (frame.type === "amble.preview.close") return { closed: true };
    return { releaseId: "r", files };
  };
  const session = await openBuildDownloadSession(request, "c");
  expect(session.files.map((entry) => entry.size)).toEqual([512 * 1024 * 1024, 512 * 1024 * 1024]);
  await session.close();
  files.push({ ...file, fileId: "c".repeat(64), size: 1 });
  await expect(openBuildDownloadSession(request, "c")).rejects.toThrow("PREVIEW_BUFFER_LIMIT");
});
