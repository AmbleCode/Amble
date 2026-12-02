import { Router, type Request as ExpressRequest } from "express";

export interface ChannelAgentWebhookService {
  handleWebhook(connectionId: string, request: Request): Promise<Response>;
}

/** Provider authentication belongs to the adapter, before parsing or dispatch. */
export function createChannelAgentWebhookRoutes(
  service: () => ChannelAgentWebhookService | undefined,
  timeoutMs = 15_000,
) {
  const router = Router();
  const handle = (request: ExpressRequest, response: import("express").Response) => {
    const current = service();
    const connectionId = request.params.connectionId;
    if (
      !current ||
      typeof connectionId !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,160}$/u.test(connectionId)
    ) {
      response.sendStatus(404);
      return;
    }
    if (request.headers["content-encoding"] && request.headers["content-encoding"] !== "identity") {
      response.sendStatus(415);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const abort = () => controller.abort();
    request.once("aborted", abort);
    response.once("close", abort);
    void (async () => {
      try {
        const isGet = request.method === "GET";
        const body = isGet ? Buffer.alloc(0) : await readBody(request, controller.signal);
        const headers = new Headers();
        for (const name of [
          "authorization",
          "content-type",
          "x-signature-ed25519",
          "x-signature-timestamp",
          "x-hub-signature-256",
          "x-twilio-signature",
          "x-lark-signature",
          "x-lark-request-timestamp",
          "x-lark-request-nonce",
          "x-spark-signature",
          "x-line-signature",
          "x-nextcloud-talk-signature",
          "x-nextcloud-talk-random",
          "x-synology-token",
          "x-webhook-token",
          "x-openclaw-token",
        ]) {
          const value = request.headers[name];
          if (typeof value === "string") headers.set(name, value);
        }
        // Only the Meta verification handshake fields are forwarded from a GET query.
        const query = isGet ? handshakeQuery(request) : new URLSearchParams();
        const incoming = new Request(
          `https://channel-agent.invalid/api/channel-agent/${encodeURIComponent(connectionId)}${isGet ? `?${query}` : ""}`,
          isGet
            ? { method: "GET", headers, signal: controller.signal }
            : { method: "POST", headers, body: new Uint8Array(body), signal: controller.signal },
        );
        const result = await abortable(
          current.handleWebhook(connectionId, incoming),
          controller.signal,
        );
        if (controller.signal.aborted || response.destroyed) return;
        // Provider callback bodies are bounded too; no upstream headers/cookies escape.
        const text = await boundedResponseText(result, controller.signal);
        response
          .status(result.status)
          .type(
            result.headers.get("content-type")?.startsWith("text/plain")
              ? "text/plain"
              : result.headers.get("content-type")?.startsWith("application/xml")
                ? "text/xml"
                : "application/json",
          )
          .send(text);
      } catch (error) {
        if (!response.headersSent && !response.destroyed) {
          let status = controller.signal.aborted ? 408 : 400;
          if (error instanceof Error && error.message === "CHANNEL_CALLBACK_TOO_LARGE")
            status = 413;
          response.status(status).json({
            code: status === 413 ? "CHANNEL_CALLBACK_TOO_LARGE" : "CHANNEL_CALLBACK_REJECTED",
          });
        }
      } finally {
        clearTimeout(timeout);
        request.removeListener("aborted", abort);
        response.removeListener("close", abort);
      }
    })();
  };
  router.post("/:connectionId", handle);
  router.get("/:connectionId", handle);
  return router;
}

function handshakeQuery(request: ExpressRequest): URLSearchParams {
  const query = new URLSearchParams();
  for (const name of ["hub.mode", "hub.verify_token", "hub.challenge"]) {
    const value = request.query[name];
    if (typeof value === "string" && value.length <= 512) query.set(name, value);
  }
  return query;
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("CHANNEL_CALLBACK_ABORTED"));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    void operation.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

async function boundedResponseText(response: Response, signal: AbortSignal): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 65_536) throw new Error("CHANNEL_CALLBACK_RESPONSE_INVALID");
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    signal.removeEventListener("abort", abort);
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function readBody(request: ExpressRequest, signal: AbortSignal): Promise<Buffer> {
  const declared = request.headers["content-length"];
  if (declared && (!/^\d+$/u.test(declared) || Number(declared) > 65_536))
    throw new Error("CHANNEL_CALLBACK_TOO_LARGE");
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    const clean = () => {
      request.removeListener("data", data);
      request.removeListener("end", end);
      request.removeListener("error", fail);
      signal.removeEventListener("abort", aborted);
    };
    const fail = (error: unknown) => {
      clean();
      reject(error);
    };
    const aborted = () => fail(new Error("CHANNEL_CALLBACK_ABORTED"));
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > 65_536) {
        request.pause();
        fail(new Error("CHANNEL_CALLBACK_TOO_LARGE"));
      } else chunks.push(chunk);
    };
    const end = () => {
      clean();
      resolve(Buffer.concat(chunks));
    };
    if (signal.aborted) {
      aborted();
      return;
    }
    signal.addEventListener("abort", aborted, { once: true });
    request.on("data", data);
    request.once("end", end);
    request.once("error", fail);
  });
}
