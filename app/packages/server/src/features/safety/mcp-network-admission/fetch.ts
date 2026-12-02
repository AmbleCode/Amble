import { request as httpRequest, type IncomingHttpHeaders, type RequestOptions } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import { admitMcpUrl, McpNetworkError, type McpNetworkPolicy } from "./admission.js";

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type PinnedSend = (
  target: { url: URL; address: string; family: 4 | 6 },
  init: { method: string; headers: Headers; body?: Uint8Array; signal: AbortSignal },
) => Promise<{ status: number; headers: Headers; body: ReadableStream<Uint8Array> | null }>;

export interface McpAdmittedFetchOptions extends McpNetworkPolicy {
  /** Test seam: replaces the socket-level request. Receives the already-admitted, pinned target. */
  readonly send?: PinnedSend;
}

function toHeaders(raw: IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    for (const entry of Array.isArray(value) ? value : [value]) headers.append(key, entry);
  }
  return headers;
}

const socketSend: PinnedSend = (target, init) =>
  new Promise((resolve, reject) => {
    const headers: Record<string, string> = {};
    init.headers.forEach((value, key) => {
      headers[key] = value;
    });
    const options: RequestOptions = {
      method: init.method,
      agent: false,
      signal: init.signal,
      headers,
      // Connect only to the admitted address; Host, SNI and certificate checks keep the hostname.
      lookup: (_name, lookupOptions, callback) =>
        callback(
          null,
          lookupOptions.all ? [{ address: target.address, family: target.family }] : target.address,
          target.family,
        ),
    };
    const request = (target.url.protocol === "https:" ? httpsRequest : httpRequest)(
      target.url,
      options,
      (response) =>
        resolve({
          status: response.statusCode ?? 0,
          headers: toHeaders(response.headers),
          body: [204, 205, 304].includes(response.statusCode ?? 0)
            ? null
            : (Readable.toWeb(response) as ReadableStream<Uint8Array>),
        }),
    );
    request.once("error", reject);
    request.end(init.body);
  });

async function bodyBytes(body: unknown): Promise<Uint8Array | undefined> {
  if (body === undefined || body === null) return undefined;
  if (typeof body === "string") return new TextEncoder().encode(body);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  throw new McpNetworkError("MCP_NETWORK_INVALID_URL");
}

/**
 * A `fetch` for MCP-originated requests. Each hop is admitted, DNS is resolved once and the
 * connection is pinned to the admitted address. Redirects follow the caller's `redirect` mode
 * (`error` is preserved; `follow` re-admits every hop; `manual` returns the 3xx). No ambient
 * proxy, cookie jar or cache is used.
 */
export function createMcpAdmittedFetch(options: McpAdmittedFetchOptions = {}): typeof fetch {
  const send = options.send ?? socketSend;
  return async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const signal = init?.signal ?? request?.signal ?? new AbortController().signal;
    const mode = init?.redirect ?? request?.redirect ?? "follow";
    let method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers ?? request?.headers);
    let body = await bodyBytes(
      init?.body ?? (request && request.body ? await request.bytes() : undefined),
    );
    let current = request ? request.url : String(input);

    for (let hop = 0; ; hop++) {
      const target = await admitMcpUrl(current, signal, options);
      let response;
      try {
        response = await send(target, { method, headers, body, signal });
      } catch {
        throw new McpNetworkError(
          signal.aborted ? "MCP_NETWORK_CANCELLED" : "MCP_NETWORK_UNAVAILABLE",
        );
      }
      const location = REDIRECT_STATUSES.has(response.status)
        ? response.headers.get("location")
        : null;
      if (!location || mode === "manual")
        return new Response(response.body, { status: response.status, headers: response.headers });
      await response.body?.cancel().catch(() => undefined);
      if (mode === "error" || hop >= MAX_REDIRECTS)
        throw new McpNetworkError("MCP_NETWORK_REDIRECT_DENIED");
      const next = new URL(location, target.url);
      if (next.origin !== target.url.origin) headers.delete("authorization");
      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) && method === "POST")
      ) {
        method = "GET";
        body = undefined;
      }
      current = next.href;
    }
  };
}
