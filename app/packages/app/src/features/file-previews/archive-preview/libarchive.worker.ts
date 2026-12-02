import { scanLibarchive } from "./libarchive-adapter";
import type { ArchiveWasmModule } from "./libarchive-adapter";
import { ARCHIVE_RUNTIME_ASSET_LIMIT } from "./worker-runtime";
import type { ArchiveWorkerRequest } from "./worker-runtime";
// Every request gets a fresh dedicated worker. Main-thread owner terminates it on timeout/abort.
const scope = globalThis as unknown as {
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  postMessage(value: unknown, transfer?: Transferable[]): void;
};
const sendWorkerResponse = scope.postMessage.bind(scope);
scope.addEventListener("message", async (event: MessageEvent<ArchiveWorkerRequest>) => {
  try {
    let supplied: Uint8Array;
    if ("wasmBinary" in event.data) {
      if ("wasmUrl" in event.data) throw new Error("Ambiguous decoder asset");
      supplied = event.data.wasmBinary;
    } else {
      const url = new URL(event.data.wasmUrl, globalThis.location.href);
      if (url.origin !== globalThis.location.origin) throw new Error("Nonlocal decoder asset");
      const response = await fetch(url, { credentials: "omit" });
      if (!response.ok) throw new Error("Missing decoder asset");
      supplied = new Uint8Array(await response.arrayBuffer());
    }
    if (
      !(supplied instanceof Uint8Array) ||
      !(supplied.buffer instanceof ArrayBuffer) ||
      !supplied.length ||
      supplied.length > ARCHIVE_RUNTIME_ASSET_LIMIT
    )
      throw new Error("Invalid decoder asset");
    // Hash and instantiate one owned snapshot; neither shared storage nor later writes can retarget it.
    const binary = supplied.slice();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", binary)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    if (hash !== "50b02123869c96cdd4604567d004d66254041721139de4e96511413db34d4a3f")
      throw new Error("Unexpected uncapped decoder asset");
    const { libarchive } = await import("libarchive-wasm");
    const result = await scanLibarchive(
      event.data.bytes,
      async () =>
        (await libarchive({
          wasmBinary: binary,
          print: () => undefined,
          printErr: () => undefined,
        })) as unknown as ArchiveWasmModule,
      event.data.selected,
    );
    sendWorkerResponse(
      { ok: true, result },
      result.selected ? [result.selected.buffer as ArrayBuffer] : [],
    );
  } catch (error) {
    sendWorkerResponse({
      ok: false,
      code:
        error instanceof Error && "code" in error ? String(error.code) : "ARCHIVE_RUNTIME_FAILED",
      message:
        error instanceof Error && "code" in error
          ? error.message
          : "The bundled archive decoder could not be initialized.",
    });
  }
});
