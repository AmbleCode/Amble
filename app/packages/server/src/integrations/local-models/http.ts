import type { LocalModelDiagnostic } from "@getpaseo/protocol/local-model-catalog";

const MAX_RESPONSE_BYTES = 1_000_000;

export interface LocalModelJsonRequest {
  url: string;
  apiKey?: string;
  timeoutMs: number;
  body?: unknown;
  fetch?: typeof fetch;
}

export interface LocalModelJsonResponse {
  status: number;
  headers: Headers;
  body: Record<string, unknown> | null;
  error?: LocalModelDiagnostic;
}

function diagnostic(code: string, message: string): LocalModelDiagnostic {
  return { code, message };
}

function validUrl(input: string): URL | null {
  try {
    const url = new URL(input);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBody(response: Response, signal: AbortSignal): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
      throw new Error("response too large");
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancelOnAbort = () => {
    void reader.cancel(signal.reason).catch(() => undefined);
  };
  signal.addEventListener("abort", cancelOnAbort, { once: true });
  try {
    while (true) {
      if (signal.aborted) throw signal.reason ?? new Error("aborted");
      const next = await reader.read();
      if (signal.aborted) throw signal.reason ?? new Error("aborted");
      if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel("response too large");
        throw new Error("response too large");
      }
      chunks.push(next.value);
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // The stream may already have been cancelled by the transport.
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", cancelOnAbort);
    reader.releaseLock();
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function requestLocalModelJson(
  input: LocalModelJsonRequest,
): Promise<LocalModelJsonResponse> {
  const headers = new Headers();
  const url = validUrl(input.url);
  if (!url) {
    return {
      status: 0,
      headers,
      body: null,
      error: diagnostic("LOCAL_MODEL_INVALID_RESPONSE", "The model server URL is invalid"),
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, input.timeoutMs));
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener(
      "abort",
      () => reject(controller.signal.reason ?? new Error("aborted")),
      { once: true },
    );
  });
  try {
    const requestHeaders = new Headers({ Accept: "application/json" });
    if (input.apiKey) requestHeaders.set("Authorization", `Bearer ${input.apiKey}`);
    if (input.body !== undefined) requestHeaders.set("Content-Type", "application/json");
    const fetchPromise = (input.fetch ?? fetch)(url, {
      method: input.body === undefined ? "GET" : "POST",
      ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
      headers: requestHeaders,
      redirect: "error",
      signal: controller.signal,
    });
    void fetchPromise.then(
      (lateResponse) => {
        if (controller.signal.aborted) void lateResponse.body?.cancel().catch(() => undefined);
        return undefined;
      },
      () => undefined,
    );
    const response = await Promise.race([fetchPromise, aborted]);
    const responseHeaders = response.headers;
    if (response.status >= 300 && response.status < 400) {
      return {
        status: response.status,
        headers: response.headers,
        body: null,
        error: diagnostic("LOCAL_MODEL_INVALID_RESPONSE", "The model server returned a redirect"),
      };
    }
    let text: string;
    try {
      text = await Promise.race([readBody(response, controller.signal), aborted]);
    } catch (error) {
      if (controller.signal.aborted) {
        return {
          status: response.status,
          headers: responseHeaders,
          body: null,
          error: diagnostic("LOCAL_MODEL_TIMEOUT", "The model server response timed out"),
        };
      }
      if (error instanceof Error && error.message === "response too large") {
        return {
          status: response.status,
          headers: responseHeaders,
          body: null,
          error: diagnostic(
            "LOCAL_MODEL_RESPONSE_TOO_LARGE",
            "The model server response is too large",
          ),
        };
      }
      return {
        status: response.status,
        headers: responseHeaders,
        body: null,
        error: diagnostic("LOCAL_MODEL_OFFLINE", "The model server response could not be read"),
      };
    }
    try {
      const parsed: unknown = JSON.parse(text);
      if (!isObject(parsed)) throw new Error("invalid JSON object");
      return { status: response.status, headers: responseHeaders, body: parsed };
    } catch {
      return {
        status: response.status,
        headers: responseHeaders,
        body: null,
        error: diagnostic("LOCAL_MODEL_INVALID_RESPONSE", "The model server returned invalid JSON"),
      };
    }
  } catch {
    return {
      status: 0,
      headers,
      body: null,
      error: diagnostic(
        controller.signal.aborted ? "LOCAL_MODEL_TIMEOUT" : "LOCAL_MODEL_OFFLINE",
        controller.signal.aborted
          ? "The model server request timed out"
          : "The model server is unavailable",
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}
