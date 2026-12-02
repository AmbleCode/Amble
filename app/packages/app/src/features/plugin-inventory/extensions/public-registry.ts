import { parseExtensionRegistry, type ExtensionRegistry } from "./registry";
import { registryFetch } from "./transport";

export const PUBLIC_REGISTRY_URL =
  "https://raw.githubusercontent.com/AmbleCode/extensions/main/extensions.json";
const MAX_BYTES = 256 * 1024;
type RegistryCode = "MARKETPLACE_CATALOG_INVALID" | "MARKETPLACE_CATALOG_UNAVAILABLE";

export interface RegistrySnapshot {
  catalog: ExtensionRegistry | null;
  checkedAt: string | null;
  refreshing: boolean;
  code: RegistryCode | null;
}

export interface RegistryClient {
  getSnapshot(): RegistrySnapshot;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  close(): void;
}

class RegistryError extends Error {
  readonly code: RegistryCode;
  constructor(code: RegistryCode) {
    super(code);
    this.code = code;
  }
}

function unavailable(): RegistryError {
  return new RegistryError("MARKETPLACE_CATALOG_UNAVAILABLE");
}

/** Fixed public metadata only: no account, selected host or configurable endpoint. */
export function createRegistryClient(fetchImpl = registryFetch, now = Date.now): RegistryClient {
  let snapshot: RegistrySnapshot = {
    catalog: null,
    checkedAt: null,
    refreshing: false,
    code: null,
  };
  const listeners = new Set<() => void>();
  let closed = false;
  let flight: Promise<void> | null = null;
  let controller: AbortController | null = null;
  let lastSuccess = -Infinity;
  function update(next: RegistrySnapshot): void {
    if (closed) return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  }
  function refresh(): Promise<void> {
    if (closed) return Promise.resolve();
    if (flight) return flight;
    if (!snapshot.code && now() - lastSuccess < 30_000) return Promise.resolve();
    const request = new AbortController();
    controller = request;
    let cancelBody: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let onAbort: () => void;
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => {
        cancelBody?.();
        reject(unavailable());
      };
      request.signal.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => request.abort(), 10_000);
    });
    async function read(): Promise<ExtensionRegistry> {
      const response = await fetchImpl(PUBLIC_REGISTRY_URL, {
        method: "GET",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        headers: { accept: "application/json, text/plain" },
        signal: request.signal,
      });
      cancelBody = () => {
        void response.body?.cancel().catch(() => undefined);
      };
      const length = response.headers.get("content-length");
      const mime = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
      const validMime = mime === "application/json" || mime === "text/plain";
      const validLength =
        length === null ||
        (/^\d+$/u.test(length) &&
          Number.isSafeInteger(Number(length)) &&
          Number(length) <= MAX_BYTES);
      const validDestination =
        !response.redirected && (!response.url || response.url === PUBLIC_REGISTRY_URL);
      if (
        request.signal.aborted ||
        response.status !== 200 ||
        !validMime ||
        !validLength ||
        !validDestination ||
        !response.body
      ) {
        cancelBody();
        throw unavailable();
      }
      const reader = response.body.getReader();
      cancelBody = () => {
        void reader.cancel().catch(() => undefined);
      };
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const result = await reader.read();
          if (request.signal.aborted) throw unavailable();
          if (result.done) break;
          size += result.value.byteLength;
          if (size > MAX_BYTES) throw unavailable();
          chunks.push(result.value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        try {
          return parseExtensionRegistry(
            JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
          );
        } catch {
          throw new RegistryError("MARKETPLACE_CATALOG_INVALID");
        }
      } finally {
        cancelBody();
        reader.releaseLock();
      }
    }
    flight = Promise.race([read(), cancelled])
      .then((catalog) => {
        if (closed) return;
        const previous = snapshot.catalog;
        const older = previous && catalog.revision < previous.revision;
        const changedRevision =
          previous &&
          catalog.revision === previous.revision &&
          JSON.stringify(catalog) !== JSON.stringify(previous);
        if (older || changedRevision) throw new RegistryError("MARKETPLACE_CATALOG_INVALID");
        lastSuccess = now();
        update({
          catalog,
          checkedAt: new Date(now()).toISOString(),
          refreshing: false,
          code: null,
        });
        return undefined;
      })
      .catch((error: unknown) => {
        const code =
          error instanceof RegistryError ? error.code : "MARKETPLACE_CATALOG_UNAVAILABLE";
        update({ ...snapshot, refreshing: false, code });
      })
      .finally(() => {
        clearTimeout(timer!);
        request.signal.removeEventListener("abort", onAbort!);
        // Expo reader cancellation does not cancel NativeRequest. Retire the socket
        // on every terminal path, after preserving the original diagnostic code.
        request.abort();
        flight = null;
        controller = null;
      });
    update({ ...snapshot, refreshing: true, code: null });
    return flight;
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    close: () => {
      closed = true;
      listeners.clear();
      controller?.abort();
    },
  };
}
