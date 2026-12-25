import { HostDirectoryEntriesSchema } from "@amble/protocol/host-directory";

interface Configuration {
  url: string;
  key: string;
}
interface DirectoryRequest {
  method: "POST";
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal;
  credentials: "omit";
  redirect: "error";
}
const MISSING_RPC_RECHECK_MS = 30 * 60_000;
const RESPONSE_MAX_BYTES = 65_536;

async function directoryJson(reader: ReadableStreamDefaultReader<Uint8Array>, signal: AbortSignal) {
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const chunk = await reader.read();
    if (signal.aborted) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > RESPONSE_MAX_BYTES) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    chunks.push(chunk.value);
  }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)) as unknown;
}

/** Account-scoped metadata only. Missing older RPCs retain the authenticated Edge route. */
export function createHostDirectoryListTransport(
  config: Configuration,
  fetcher: (url: string, init: DirectoryRequest) => Promise<Response> = fetch,
  now: () => number = Date.now,
) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.url))
    throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
  let legacyUntil = -Infinity;
  return async (token: string, lifetime?: AbortSignal) => {
    const controller = new AbortController();
    let activeReader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const abort = () => {
      controller.abort();
      void activeReader?.cancel().catch(() => {});
    };
    lifetime?.addEventListener("abort", abort, { once: true });
    if (lifetime?.aborted) abort();
    const timer = setTimeout(abort, 15_000);
    const send = async (rpc: boolean) => {
      if (controller.signal.aborted) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      const url =
        config.url +
        (rpc
          ? "/rest/v1/rpc/amble_host_directory_list"
          : "/functions/v1/amble-host-directory/list");
      const response = await fetcher(url, {
        method: "POST",
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: "{}",
        signal: controller.signal,
        credentials: "omit",
        redirect: "error",
      });
      if (
        response.redirected ||
        (response.url && response.url !== url) ||
        !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
      )
        throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      const reader = response.body?.getReader();
      if (!reader) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      activeReader = reader;
      let value: unknown;
      try {
        value = await directoryJson(reader, controller.signal);
      } finally {
        await reader.cancel().catch(() => {});
        if (activeReader === reader) activeReader = undefined;
      }
      if (
        rpc &&
        response.status === 404 &&
        value &&
        typeof value === "object" &&
        "code" in value &&
        value.code === "PGRST202"
      )
        return null;
      if (!response.ok) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      return HostDirectoryEntriesSchema.parse(value);
    };
    try {
      if (now() >= legacyUntil) {
        const value = await send(true);
        if (value) return value;
        legacyUntil = now() + MISSING_RPC_RECHECK_MS;
      }
      const result = await send(false);
      if (!result) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      return result;
    } catch {
      throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    } finally {
      clearTimeout(timer);
      lifetime?.removeEventListener("abort", abort);
      controller.abort();
    }
  };
}
