import type { ArchiveDecoderRuntime } from "./libarchive-adapter";
import { createArchiveWorkerRuntime } from "./worker-runtime";

export function createArchiveRuntime(signal?: AbortSignal): ArchiveDecoderRuntime {
  return createArchiveWorkerRuntime({
    signal,
    isAvailable: () => typeof Worker !== "undefined" && typeof location !== "undefined",
    startWorker() {
      // Keep literal URL resolution outside Worker(): Metro otherwise imports it as source.
      const workerUrl = new URL("/archive-preview/decoder.js", location.href).href;
      const wasmUrl = new URL("/archive-preview/libarchive.wasm", location.href).href;
      return {
        worker: new Worker(workerUrl),
        wasm: { wasmUrl },
        release() {},
      };
    },
  });
}
