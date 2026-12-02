import type { ArchiveDecoderRuntime } from "./libarchive-adapter";
import { ARCHIVE_RUNTIME_ASSET_LIMIT, createArchiveWorkerRuntime } from "./worker-runtime";

function packagedRoot(): URL {
  const value: unknown = Reflect.get(globalThis, "__AMBLE_STUDIO_RESOURCE_ROOT__");
  if (typeof value !== "string") throw new Error("Missing Studio resource root");
  const root = new URL(value);
  if (root.protocol !== "https:" || root.username || root.password || root.search || root.hash)
    throw new Error("Invalid Studio resource root");
  return new URL(root.href.replace(/\/$/u, "") + "/");
}
async function readAsset(url: URL, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted();
  const response = await fetch(url, { credentials: "omit", redirect: "error", signal });
  signal.throwIfAborted();
  if (!response.ok || !response.body) throw new Error("Missing bundled decoder asset");
  const declared = response.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/u.test(declared) || Number(declared) > ARCHIVE_RUNTIME_ASSET_LIMIT)
  )
    throw new Error("Oversized bundled decoder asset");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let complete = false;
  try {
    for (;;) {
      const next = await reader.read();
      signal.throwIfAborted();
      if (next.done) {
        complete = true;
        break;
      }
      if (next.value.length > ARCHIVE_RUNTIME_ASSET_LIMIT - size)
        throw new Error("Oversized bundled decoder asset");
      chunks.push(next.value);
      size += next.value.length;
    }
  } finally {
    // Abort/size denial owns the result; stream cancellation cannot replace that failure.
    if (!complete) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (!size) throw new Error("Empty bundled decoder asset");
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** Metro selects this adapter only for Studio; ordinary web/native keep their existing owners. */
export function createArchiveRuntime(signal?: AbortSignal): ArchiveDecoderRuntime {
  return createArchiveWorkerRuntime({
    signal,
    isAvailable: () => typeof Worker !== "undefined" && typeof fetch !== "undefined",
    async startWorker(loadSignal) {
      const root = packagedRoot();
      const [decoder, wasmBinary] = await Promise.all([
        readAsset(new URL("archive-preview/decoder.js", root), loadSignal),
        readAsset(new URL("archive-preview/libarchive.wasm", root), loadSignal),
      ]);
      loadSignal.throwIfAborted();
      const url = URL.createObjectURL(new Blob([decoder], { type: "text/javascript" }));
      let worker: Worker;
      try {
        loadSignal.throwIfAborted();
        worker = new Worker(url);
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      }
      return {
        worker,
        wasm: { wasmBinary },
        release() {
          URL.revokeObjectURL(url);
        },
      };
    },
  });
}
