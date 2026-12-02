import type { FlyApiClient, FlyApiRequest, FlyApiResponse } from "./types.js";

export interface FlyApiClientOptions {
  getAccessToken(): string | undefined;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  responseLimitBytes?: number;
}

const ROUTE = /^\/v1\/apps(?:[/?][A-Za-z0-9_\-./?=&%]*)?$/u;
const TOKEN = /^(?:FlyV1 [A-Za-z0-9_+/=,.-]+|[A-Za-z0-9._~+/=-]+)$/u;

/** Fly Machines HTTP boundary: fixed origin, no redirects, bounded time and size. */
export function createFlyApiClient(options: FlyApiClientOptions): FlyApiClient {
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const limit = options.responseLimitBytes ?? 1024 * 1024;
  return {
    async request(input: FlyApiRequest): Promise<FlyApiResponse> {
      if (!ROUTE.test(input.path) || input.path.includes("..")) {
        throw new Error("Fly route rejected");
      }
      const token = options.getAccessToken();
      if (!token || token.length > 16384 || !TOKEN.test(token)) {
        throw new Error("Fly access token unavailable");
      }
      const response = await fetcher(`https://api.machines.dev${input.path}`, {
        method: input.method,
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: "application/json",
          authorization: token.startsWith("FlyV1 ") ? token : `Bearer ${token}`,
          ...(input.body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
      });
      const text = await response.text();
      if (text.length > limit) throw new Error("Fly response too large");
      let body: unknown;
      if (text.length > 0) {
        try {
          body = JSON.parse(text);
        } catch {
          body = undefined;
        }
      }
      return { status: response.status, body };
    },
  };
}
