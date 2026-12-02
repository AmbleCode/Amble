import { expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { downloadNativeArtifact } from "./download";
import { receipt } from "./test-fixture";
import type { NativeArtifactExportUiClient } from "./download";
const bytes = new Uint8Array([1, 2, 3]);
const digest = createHash("sha256").update(bytes).digest("hex");
function client(): NativeArtifactExportUiClient {
  return {
    async request({ action }) {
      if (action.kind === "prepare-download")
        return {
          kind: "download-ready",
          operationId: "export",
          artifactId: "artifact",
          token: "token",
        };
      if (action.kind !== "download") throw new Error("unexpected");
      let result: import("@getpaseo/protocol/file-download").FileDownloadResult;
      if (action.command.action === "open")
        result = { status: "opened", transferId: "transfer", fileName: "app.ipa", size: 3 };
      else if (action.command.action === "close") result = { status: "closed" };
      else
        result = {
          status: "chunk",
          transferId: "transfer",
          offset: 0,
          data: btoa(String.fromCharCode(...bytes)),
          sha256: digest,
        };
      return { kind: "download", operationId: "export", artifactId: "artifact", result };
    },
  };
}
test("validates receipt digest before committing receiving Save sink", async () => {
  const sink = {
    write: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  await expect(
    downloadNativeArtifact({
      client: client(),
      workspaceId: "target",
      receipt: { ...receipt, artifact: { ...receipt.artifact, sha256: digest } },
      signal: new AbortController().signal,
      prepare: async () => ({ sink, saveId: "local-save", completion: "saved" }),
      progress: vi.fn(),
    }),
  ).resolves.toEqual({ status: "saved", saveId: "local-save" });
  expect(sink.finish).toHaveBeenCalledWith(3, digest);
});
test("matching sender bytes/final hash cannot substitute a different reviewed receipt", async () => {
  const sink = {
    write: vi.fn(async () => {}),
    finish: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  await expect(
    downloadNativeArtifact({
      client: client(),
      workspaceId: "target",
      receipt,
      signal: new AbortController().signal,
      prepare: async () => ({ sink, completion: "saved" }),
      progress: vi.fn(),
    }),
  ).rejects.toThrow("DOWNLOAD_INTEGRITY_FAILED");
  expect(sink.finish).not.toHaveBeenCalled();
  expect(sink.abort).toHaveBeenCalled();
});
test("Save cancellation starts no token request or whole-file fallback", async () => {
  const peer = client();
  const request = vi.spyOn(peer, "request");
  await expect(
    downloadNativeArtifact({
      client: peer,
      workspaceId: "target",
      receipt,
      signal: new AbortController().signal,
      prepare: async () => {
        throw new Error("DOWNLOAD_CANCELLED");
      },
      progress: vi.fn(),
    }),
  ).rejects.toThrow("DOWNLOAD_CANCELLED");
  expect(request).not.toHaveBeenCalled();
});
