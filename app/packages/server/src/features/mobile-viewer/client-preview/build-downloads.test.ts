import { expect, test, vi } from "vitest";
import { readBuildDownload } from "./build-downloads.js";

const target = { workspaceId: "workspace", scriptName: "amble-local-publish:app" };
const runtime = { port: 1234, runtimeId: "runtime", releaseId: "a".repeat(32) };
const file = { fileId: "b".repeat(64), name: "app.zip", size: 1, sha256: "c".repeat(64) };
const access = { credential: "credential", token: "lease" };

test("manifest pagination stays release-bound and within the existing response envelope", async () => {
  const files = Array.from({ length: 256 }, (_, index) => ({
    ...file,
    name: `${index}-${"n".repeat(495)}.zip`,
  }));
  const result = await readBuildDownload({
    target,
    request: { type: "amble.preview.build.files", ...access },
    assertAuthorized: async () => {},
    port: {
      resolvePreviewRuntime: () => runtime,
      listDownloadFiles: async () => files,
      readDownloadChunk: vi.fn(),
    },
  });
  expect(result).toMatchObject({ releaseId: runtime.releaseId, nextOffset: 32 });
  expect("files" in result && result.files).toHaveLength(32);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(65536);
});

test.each(["revoked", "replaced"])(
  "a %s asynchronous artifact read emits no result",
  async (change) => {
    let allowed = true;
    let current = runtime;
    const request = {
      type: "amble.preview.build.chunk" as const,
      ...access,
      releaseId: runtime.releaseId,
      fileId: file.fileId,
      offset: 0,
      length: 1,
    };
    await expect(
      readBuildDownload({
        target,
        request,
        assertAuthorized: async () => {
          if (!allowed) throw new Error("PREVIEW_ACCESS_DENIED");
        },
        port: {
          resolvePreviewRuntime: () => current,
          listDownloadFiles: vi.fn(),
          readDownloadChunk: async () => {
            if (change === "revoked") allowed = false;
            else current = { ...runtime, runtimeId: "replacement" };
            return {
              fileId: request.fileId,
              releaseId: request.releaseId,
              offset: request.offset,
              totalBytes: 1,
              dataBase64: "YQ==",
            };
          },
        },
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  },
);

test("wrong release and malformed callback bytes are denied before delivery", async () => {
  const read = vi.fn(async () => ({
    fileId: file.fileId,
    releaseId: runtime.releaseId,
    offset: 0,
    totalBytes: 1,
    dataBase64: "!!!!",
  }));
  const port = {
    resolvePreviewRuntime: () => runtime,
    listDownloadFiles: vi.fn(),
    readDownloadChunk: read,
  };
  const request = {
    type: "amble.preview.build.chunk" as const,
    ...access,
    releaseId: "d".repeat(32),
    fileId: file.fileId,
    offset: 0,
    length: 1,
  };
  await expect(
    readBuildDownload({ port, target, request, assertAuthorized: async () => {} }),
  ).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
  await expect(
    readBuildDownload({
      port,
      target,
      request: { ...request, releaseId: runtime.releaseId },
      assertAuthorized: async () => {},
    }),
  ).rejects.toThrow();
});
