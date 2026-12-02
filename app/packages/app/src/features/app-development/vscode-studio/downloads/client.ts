import { DOWNLOAD_CHUNK_BYTES } from "@getpaseo/protocol/file-download";
import type { StudioBootTransportIdentity } from "../protocol";
import type { BuildSink } from "../../../mobile-viewer/client-preview/download-transfer/index";
import type { DownloadSink } from "../../../file-previews/file-downloads/transfer/index";
import {
  DOWNLOAD_CHANNEL,
  DOWNLOAD_CHUNK_LIMIT,
  parseDownloadResponse,
  validDescriptor,
  validDigest,
  type SaveDescriptor,
} from "./wire";
export function createStudioDownloadClient(input: {
  identity: StudioBootTransportIdentity;
  postMessage(message: unknown): void;
  subscribe(listener: (message: unknown) => void): () => void;
  isAvailable(): boolean;
  timeoutMs?: number;
}) {
  let disposed = false;
  let counter = 0;
  const saves = new Set<string>();
  const pending = new Map<
    string,
    {
      resolve(saveId?: string): void;
      reject(error: Error): void;
      timer: ReturnType<typeof setTimeout>;
      opening: boolean;
    }
  >();
  const send = (body: object, cleanup = false) =>
    new Promise<string | undefined>((resolve, reject) => {
      if (disposed || (!cleanup && !input.isAvailable())) {
        reject(new Error("DOWNLOAD_DENIED"));
        return;
      }
      if (pending.size >= (cleanup ? 12 : 8)) {
        reject(new Error("DOWNLOAD_LIMIT"));
        return;
      }
      const requestId = `request_${++counter}`;
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error("DOWNLOAD_SAVE_FAILED"));
        // A stalled peer cannot retain a partial artifact indefinitely.
        if (!cleanup)
          for (const saveId of saves) void send({ kind: "abort", saveId }, true).catch(() => {});
      }, input.timeoutMs ?? 120000);
      pending.set(requestId, {
        resolve,
        reject,
        timer,
        opening: (body as { kind?: string }).kind === "open",
      });
      try {
        input.postMessage({
          ...input.identity,
          channel: DOWNLOAD_CHANNEL,
          version: 1,
          requestId,
          ...body,
        }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
      } catch {
        clearTimeout(timer);
        pending.delete(requestId);
        reject(new Error("DOWNLOAD_SAVE_FAILED"));
      }
    });
  const unsubscribe = input.subscribe((raw) => {
    const response = parseDownloadResponse(raw, input.identity);
    if (!response) return;
    const request = pending.get(response.requestId);
    if (!request) {
      if (response.kind === "ok" && response.saveId && !saves.has(response.saveId))
        void send({ kind: "abort", saveId: response.saveId }, true).catch(() => {});
      return;
    }
    pending.delete(response.requestId);
    clearTimeout(request.timer);
    if (response.kind === "error") request.reject(new Error(response.code));
    else {
      if (request.opening && response.saveId) saves.add(response.saveId);
      request.resolve(response.saveId);
    }
  });
  const prepare = async (file: SaveDescriptor) => {
    if (!validDescriptor(file)) throw new Error("DOWNLOAD_LIMIT");
    const saveId = await send({ kind: "open", file });
    if (!saveId) throw new Error("DOWNLOAD_SAVE_FAILED");
    if (disposed || !input.isAvailable()) {
      if (!disposed) await send({ kind: "abort", saveId }, true).catch(() => {});
      saves.delete(saveId);
      throw new Error("DOWNLOAD_DENIED");
    }
    saves.add(saveId);
    let offset = 0;
    let closed = false;
    let busy = false;
    const write = async (bytes: Uint8Array, expectedOffset = offset) => {
      if (
        closed ||
        busy ||
        expectedOffset !== offset ||
        bytes.length > DOWNLOAD_CHUNK_BYTES ||
        offset + bytes.length > file.size
      )
        throw new Error("DOWNLOAD_LIMIT");
      if (bytes.length === 0) return;
      busy = true;
      try {
        for (let start = 0; start < bytes.length; start += DOWNLOAD_CHUNK_LIMIT) {
          if (closed) throw new Error("DOWNLOAD_CANCELLED");
          const chunk = bytes.subarray(start, start + DOWNLOAD_CHUNK_LIMIT);
          await send({ kind: "write", saveId, offset, bytes: Array.from(chunk) });
          offset += chunk.length;
        }
      } finally {
        busy = false;
      }
    };
    const abort = async () => {
      if (closed) return;
      closed = true;
      saves.delete(saveId);
      await send({ kind: "abort", saveId }, true);
    };
    const finish = async (size: number, sha256: string) => {
      if (closed || busy || size !== file.size || offset !== file.size)
        throw new Error("DOWNLOAD_INTEGRITY_FAILED");
      await send({ kind: "commit", saveId, size, sha256 });
      closed = true;
      saves.delete(saveId);
    };
    return { write, finish, abort };
  };
  return {
    async prepareBuildSave(file: SaveDescriptor): Promise<{ sink: BuildSink; result: string }> {
      if (!validDigest(file.sha256)) throw new Error("DOWNLOAD_INTEGRITY_FAILED");
      const sink = await prepare({ ...file, name: file.name.split(/[/\\]/u).pop() || "build" });
      return {
        result: "Saved",
        sink: {
          write: (bytes) => sink.write(bytes),
          close: () => sink.finish(file.size, file.sha256!),
          abort: sink.abort,
        },
      };
    },
    async prepareFileSave(size: number, name: string): Promise<DownloadSink> {
      return prepare({ size, name });
    },
    dispose() {
      if (disposed) return;
      for (const saveId of saves) {
        try {
          input.postMessage({
            ...input.identity,
            channel: DOWNLOAD_CHANNEL,
            version: 1,
            requestId: `request_${++counter}`,
            kind: "abort",
            saveId,
          }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
        } catch {}
      }
      disposed = true;
      saves.clear();
      unsubscribe();
      for (const request of pending.values()) {
        clearTimeout(request.timer);
        request.reject(new Error("DOWNLOAD_CANCELLED"));
      }
      pending.clear();
    },
  };
}
