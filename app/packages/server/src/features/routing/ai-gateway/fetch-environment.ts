import type { AiGatewayEnvironment, AiGatewayProbeHttpResponse } from "./probe.js";

/**
 * Host-local fetch environment for gateway requests. The gateway runs on (or is
 * reachable from) the host, so the daemon performs the request; a phone client never
 * fetches a loopback address.
 */
export function createAiGatewayFetchEnvironment(): AiGatewayEnvironment {
  return {
    async request({ url, headers, timeoutMs, maxBytes }): Promise<AiGatewayProbeHttpResponse> {
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(new Error(`Gateway probe timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
      try {
        const response = await fetch(url, {
          headers,
          redirect: "error",
          signal: controller.signal,
        });
        const body = await readBodyCapped(response, maxBytes);
        return { status: response.status, body };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

async function readBodyCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    return "";
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new Error(`Gateway response exceeded ${Math.round(maxBytes / (1024 * 1024))} MB`);
      }
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks).toString("utf8");
}
