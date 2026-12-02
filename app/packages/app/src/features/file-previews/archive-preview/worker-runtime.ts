import { ArchiveError, ARCHIVE_LIMITS } from "./archive-core";
import type { ArchiveDecoderRuntime, LibarchiveMember } from "./libarchive-adapter";

export const ARCHIVE_RUNTIME_ASSET_LIMIT = 1024 * 1024;
export type ArchiveWorkerWasm = { wasmUrl: string } | { wasmBinary: Uint8Array };
export type ArchiveWorkerRequest = ArchiveWorkerWasm & {
  bytes: Uint8Array;
  selected?: string;
};
interface ArchiveWorkerResult {
  members: LibarchiveMember[];
  selected?: Uint8Array;
}
export type ArchiveWorkerResponse =
  | { ok: true; result: ArchiveWorkerResult }
  | { ok: false; code: string; message: string };
export interface ArchiveWorker {
  addEventListener(
    type: "message",
    listener: (event: MessageEvent<ArchiveWorkerResponse>) => void,
    options: { once: boolean },
  ): void;
  addEventListener(type: "error", listener: () => void, options: { once: boolean }): void;
  postMessage(request: ArchiveWorkerRequest, transfer: Transferable[]): void;
  terminate(): void;
}
export interface ArchiveWorkerHandle {
  worker: ArchiveWorker;
  wasm: ArchiveWorkerWasm;
  release(): void;
}
interface ArchiveWorkerOptions {
  signal?: AbortSignal;
  isAvailable(): boolean;
  startWorker(signal: AbortSignal): ArchiveWorkerHandle | Promise<ArchiveWorkerHandle>;
}
function disposeHandle(handle: ArchiveWorkerHandle) {
  try {
    handle.worker.terminate();
  } catch {
    // A retired handle may throw; still release its other resources and settle the original result.
  }
  try {
    handle.release();
  } catch {
    // Cleanup cannot replace completion/cancellation or create a late unhandled rejection.
  }
}
function unavailable() {
  return new ArchiveError(
    "ARCHIVE_RUNTIME_REQUIRED",
    "The bundled archive decoder is unavailable on this client.",
  );
}

/** One deadline and disposal owner covers both asset loading and dedicated worker execution. */
export function createArchiveWorkerRuntime(options: ArchiveWorkerOptions): ArchiveDecoderRuntime {
  return {
    scan(bytes, selected) {
      const deadline = Date.now() + 10000;
      if (!options.isAvailable()) return Promise.reject(unavailable());
      if (bytes.length > ARCHIVE_LIMITS.input)
        return Promise.reject(
          new ArchiveError("ARCHIVE_INPUT_LIMIT", "This archive exceeds the preview size limit."),
        );
      if (options.signal?.aborted)
        return Promise.reject(
          new ArchiveError("ARCHIVE_CANCELLED", "Archive preview was cancelled."),
        );
      return new Promise((resolve, reject) => {
        const controller = new AbortController();
        const copy = bytes.slice();
        let handle: ArchiveWorkerHandle | undefined;
        let settled = false;
        const abort = () =>
          finish(new ArchiveError("ARCHIVE_CANCELLED", "Archive preview was cancelled."));
        const timer = setTimeout(
          () =>
            finish(
              new ArchiveError("ARCHIVE_TIMEOUT", "This archive took too long to decode safely."),
            ),
          Math.max(0, deadline - Date.now()),
        );
        options.signal?.addEventListener("abort", abort, { once: true });

        function finish(error?: ArchiveError, result?: ArchiveWorkerResult) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          options.signal?.removeEventListener("abort", abort);
          controller.abort();
          if (handle) {
            const owned = handle;
            handle = undefined;
            disposeHandle(owned);
          }
          if (error) reject(error);
          else resolve(result!);
        }
        function failed() {
          finish(unavailable());
        }
        function started(owned: ArchiveWorkerHandle) {
          if (settled) {
            disposeHandle(owned);
            return;
          }
          handle = owned;
          if (Date.now() >= deadline) {
            finish(
              new ArchiveError("ARCHIVE_TIMEOUT", "This archive took too long to decode safely."),
            );
            return;
          }
          try {
            owned.worker.addEventListener("error", failed, { once: true });
            owned.worker.addEventListener(
              "message",
              (event) => {
                if (settled) return;
                if (event.data.ok) finish(undefined, event.data.result);
                else finish(new ArchiveError(event.data.code, event.data.message));
              },
              { once: true },
            );
            if (settled) return;
            const wasm =
              "wasmBinary" in owned.wasm
                ? { wasmBinary: owned.wasm.wasmBinary.slice() }
                : owned.wasm;
            const transfer: Transferable[] = [copy.buffer];
            if ("wasmBinary" in wasm) transfer.push(wasm.wasmBinary.buffer);
            owned.worker.postMessage({ bytes: copy, selected, ...wasm }, transfer);
          } catch {
            failed();
          }
        }
        try {
          const pending = options.startWorker(controller.signal);
          // Keep the ordinary web worker's synchronous startup and first postMessage.
          if ("then" in pending) void pending.then(started, failed);
          else started(pending);
        } catch {
          failed();
        }
      });
    },
  };
}
