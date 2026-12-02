import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { resolveEndpoint, type AddressResolver } from "./endpoint-policy.js";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError } from "./errors.js";

export interface AgUiLimits {
  connectTimeoutMs: number;
  /** Most bytes read from one run's response. */
  maxResponseBytes: number;
}

export const DEFAULT_LIMITS: AgUiLimits = {
  connectTimeoutMs: 15_000,
  maxResponseBytes: 32 * 1024 * 1024,
};

export interface GuardedFetchOptions {
  /** The one URL this fetch may call. Anything else is refused. */
  url: string;
  /** Header name and full value to send, read at call time. Never logged. */
  credentialHeader?: () => { name: string; value: string } | null;
  resolver?: AddressResolver;
  limits?: Partial<AgUiLimits>;
  /**
   * The host:port the Owner confirmed as a private-network endpoint, read on every call so a
   * revoked confirmation stops the next connect.
   */
  privateNetworkHostPort?: () => string | undefined;
}

/** Cap total bytes read; a stream over the cap errors with AGUI_RESPONSE_TOO_LARGE. */
function limitBody(body: ReadableStream<Uint8Array>, maxBytes: number): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let total = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) return controller.close();
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return controller.error(new AgUiError(AG_UI_DIAGNOSTIC_CODES.RESPONSE_TOO_LARGE));
      }
      controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/**
 * The only network path the feature uses. It re-validates and resolves the endpoint on every
 * call, connects to the address it classified (no second lookup), refuses redirects, sends the
 * credential only to that exact URL, and bounds connect time and response size.
 */
export function createGuardedFetch(options: GuardedFetchOptions) {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  // The Owner's private-network confirmation is read here on every call, never cached.
  const resolveTarget = (url: string, signal: AbortSignal) =>
    resolveEndpoint(url, options.resolver, signal, options.privateNetworkHostPort?.());
  return async (url: string, init: RequestInit): Promise<Response> => {
    if (url !== options.url) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.ENDPOINT_BLOCKED);
    const outer = init.signal ?? undefined;
    const controller = new AbortController();
    const signal = outer ? AbortSignal.any([outer, controller.signal]) : controller.signal;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, limits.connectTimeoutMs);
    const dispatcherRef: { current?: Agent } = {};
    try {
      const target = await resolveTarget(url, signal);
      const family = isIP(target.address);
      dispatcherRef.current = new Agent({
        connect: {
          lookup: (_host, lookupOptions, callback) => {
            if ((lookupOptions as { all?: boolean }).all) {
              (callback as unknown as (e: null, a: unknown) => void)(null, [
                { address: target.address, family },
              ]);
            } else callback(null, target.address, family);
          },
        },
      });
      const headers = new Headers(init.headers);
      const credential = options.credentialHeader?.();
      if (credential) headers.set(credential.name, credential.value);
      const response = await undiciFetch(target.url, {
        method: init.method,
        body: init.body as string | undefined,
        headers: Object.fromEntries(headers),
        redirect: "manual",
        signal,
        dispatcher: dispatcherRef.current,
      });
      clearTimeout(timer);
      if (response.status >= 300 && response.status < 400) {
        void response.body?.cancel().catch(() => undefined);
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.REDIRECT_REFUSED);
      }
      if (response.status === 401 || response.status === 403) {
        void response.body?.cancel().catch(() => undefined);
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.UNAUTHORIZED);
      }
      if (!response.ok || !response.body) {
        void response.body?.cancel().catch(() => undefined);
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
      }
      const type = response.headers.get("content-type") ?? "";
      if (!/^(text\/event-stream|application\/vnd\.ag-ui\.event\+proto)/i.test(type)) {
        void response.body.cancel().catch(() => undefined);
        throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
      }
      const dispatcher = dispatcherRef.current;
      const body = limitBody(response.body as ReadableStream<Uint8Array>, limits.maxResponseBytes);
      const closing = body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          flush: () => void dispatcher.close().catch(() => undefined),
        }),
      );
      return new Response(closing, {
        status: response.status,
        headers: { "content-type": type },
      });
    } catch (error) {
      clearTimeout(timer);
      void dispatcherRef.current?.destroy().catch(() => undefined);
      if (error instanceof AgUiError) throw error;
      throw new AgUiError(
        timedOut ? AG_UI_DIAGNOSTIC_CODES.TIMEOUT : AG_UI_DIAGNOSTIC_CODES.UNREACHABLE,
      );
    }
  };
}
