import { sha256 } from "@noble/hashes/sha2.js";
import {
  LocalPublishDownloadChunkSchema,
  LocalPublishDownloadFileSchema,
  LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES,
  type LocalPublishDownloadFile,
} from "@getpaseo/protocol/local-publish";

export const BUILD_BLOB_LIMIT = 16 * 1024 * 1024;
export const BUILD_STREAMING_SAVE_MESSAGE =
  "This file needs a browser that supports streaming saves. The fallback supports files up to 16 MiB.";
export interface BuildByteSource {
  releaseId: string;
  read(fileId: string, offset: number, length: number): Promise<unknown>;
  close(): Promise<void>;
}
export interface BuildSink {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

/** Commit only a contiguous, identity-bound and digest-verified artifact. */
export async function transferBuildFile(
  source: BuildByteSource,
  descriptor: LocalPublishDownloadFile,
  sink: BuildSink,
  signal: AbortSignal,
  progress: (received: number) => void = () => undefined,
) {
  const file = LocalPublishDownloadFileSchema.parse(descriptor);
  const hash = sha256.create();
  let received = 0;
  try {
    signal.throwIfAborted();
    while (received < file.size) {
      const length = Math.min(LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES, file.size - received);
      const chunk = LocalPublishDownloadChunkSchema.parse(
        await source.read(file.fileId, received, length),
      );
      signal.throwIfAborted();
      const bytes = Uint8Array.from(atob(chunk.dataBase64), (char) => char.charCodeAt(0));
      if (
        chunk.releaseId !== source.releaseId ||
        chunk.fileId !== file.fileId ||
        chunk.offset !== received ||
        chunk.totalBytes !== file.size ||
        bytes.length !== length
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      hash.update(bytes);
      await sink.write(bytes);
      signal.throwIfAborted();
      received += bytes.length;
      progress(received);
    }
    const digest = Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (digest !== file.sha256) throw new Error("LOCAL_PUBLISH_OUTPUT_CHANGED");
    signal.throwIfAborted();
    await sink.close();
  } catch (error) {
    await sink.abort().catch(() => undefined);
    throw error;
  } finally {
    hash.destroy();
    await source.close();
  }
}

interface WritableHandle {
  createWritable(): Promise<BuildSink>;
}

export type BuildSaveAdapter = (
  file: LocalPublishDownloadFile,
) => Promise<{ sink: BuildSink; result: string }>;
let installedSaveAdapter: BuildSaveAdapter | undefined;
/** A real platform composition owns registration and retirement. No browser-origin bypass. */
export function installBuildSaveAdapter(adapter: BuildSaveAdapter): () => void {
  installedSaveAdapter = adapter;
  return () => {
    if (installedSaveAdapter === adapter) installedSaveAdapter = undefined;
  };
}
type SaveWindow = Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<WritableHandle>;
};

/** Called synchronously from a user gesture, before any network request. */
export function prepareBuildSave(
  file: LocalPublishDownloadFile,
): Promise<{ sink: BuildSink; result: string }> {
  if (installedSaveAdapter) return installedSaveAdapter(LocalPublishDownloadFileSchema.parse(file));
  if (typeof window === "undefined") return Promise.reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
  const target = window as SaveWindow;
  const name = file.name.split("/").pop() || "build";
  if (target.isSecureContext && target.showSaveFilePicker) {
    const picking = target.showSaveFilePicker({ suggestedName: name });
    return picking.then(async (handle) => ({
      sink: await handle.createWritable(),
      result: "Saved",
    }));
  }
  if (file.size > BUILD_BLOB_LIMIT) return Promise.reject(new Error(BUILD_STREAMING_SAVE_MESSAGE));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  return Promise.resolve({
    result: "Download started",
    sink: {
      async write(bytes) {
        size += bytes.length;
        if (size > BUILD_BLOB_LIMIT) throw new Error("PREVIEW_BUFFER_LIMIT");
        chunks.push(new Uint8Array(bytes));
      },
      async close() {
        const url = URL.createObjectURL(new Blob(chunks, { type: "application/octet-stream" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        chunks.length = 0;
      },
      async abort() {
        chunks.length = 0;
      },
    },
  });
}
