import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";
import {
  RemoteModelInputSchema,
  RemoteModelOutputSchema,
  type RemoteModelInput,
  type RemoteModelOutput,
} from "@getpaseo/protocol/remote-models";
import { RemoteModelError } from "./broker.js";
import { RemoteInferenceQueue } from "./inference-queue.js";

const MAX_BODY_BYTES = 524_288;
const MAX_PENDING_REQUESTS = 8;
const REQUEST_TIMEOUT_MS = 180_000;
const NativeCall = z.object({
  id: z.string(),
  type: z.literal("function"),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
const Completion = z.object({
  model: z.string(),
  stream: z.boolean().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["system", "user", "assistant", "tool"]),
        content: z
          .union([
            z.string(),
            z.array(z.object({ type: z.literal("text"), text: z.string() })).max(128),
          ])
          .nullable(),
        tool_calls: z.array(NativeCall).optional(),
        tool_call_id: z.string().optional(),
      }),
    )
    .min(1)
    .max(256),
  tools: z
    .array(
      z.object({
        type: z.literal("function"),
        function: z.object({
          name: z.string(),
          description: z.string().optional(),
          parameters: z.record(z.string(), z.unknown()),
        }),
      }),
    )
    .max(32)
    .optional(),
  tool_choice: z
    .union([
      z.enum(["auto", "none", "required"]),
      z.object({
        type: z.literal("function"),
        function: z.object({ name: z.string() }),
      }),
    ])
    .optional(),
});

export interface RemoteInferenceServerOptions {
  /** Exact execution-profile model; requests cannot choose a different source. */
  model: string;
  /** Host-owned gateway catalog. Omitted by exact-model paired routes. */
  models?(): Promise<readonly string[]>;
  signal: AbortSignal;
  authorize(): Promise<void>;
  complete(input: RemoteModelInput, signal: AbortSignal, model: string): Promise<RemoteModelOutput>;
  /** Includes parsing, queue wait and source inference; never exceeds the native deadline. */
  timeoutMs?: number;
}

function respond(response: ServerResponse, status: number, value: unknown) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

function failure(response: ServerResponse, status: number, code: string) {
  respond(response, status, { error: { message: code, type: "remote_model_error", code } });
}

function hasCredential(request: IncomingMessage, token: string): boolean {
  const actual = Buffer.from(request.headers.authorization ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readCompletion(request: IncomingMessage, signal: AbortSignal) {
  signal.throwIfAborted();
  const declared = Number(request.headers["content-length"] ?? 0);
  if (!Number.isSafeInteger(declared) || declared < 0 || declared > MAX_BODY_BYTES)
    throw new RemoteModelError("REMOTE_MODEL_DENIED");
  let length = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    signal.throwIfAborted();
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += bytes.byteLength;
    if (length > MAX_BODY_BYTES) throw new RemoteModelError("REMOTE_MODEL_DENIED");
    chunks.push(bytes);
  }
  signal.throwIfAborted();
  return Completion.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

/** Stop waiting promptly without treating cancellation as completion of the operation. */
function waitForRequest<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    void operation.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        return resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        return reject(error);
      },
    );
    if (signal.aborted) abort();
  });
}

function asInput(body: z.infer<typeof Completion>): RemoteModelInput {
  let tools = body.tool_choice === "none" ? [] : (body.tools ?? []);
  if (typeof body.tool_choice === "object") {
    const chosen = body.tool_choice.function.name;
    tools = tools.filter((tool) => tool.function.name === chosen);
    if (tools.length !== 1) throw new RemoteModelError("REMOTE_MODEL_DENIED");
  }
  return RemoteModelInputSchema.parse({
    messages: body.messages.map((message) => ({
      role: message.role,
      content: Array.isArray(message.content)
        ? message.content.map((part) => part.text).join("\n")
        : (message.content ?? ""),
      ...(message.tool_call_id ? { toolCallId: message.tool_call_id } : {}),
      ...(message.tool_calls
        ? {
            toolCalls: message.tool_calls.map((call) => ({
              id: call.id,
              name: call.function.name,
              arguments: call.function.arguments,
            })),
          }
        : {}),
    })),
    tools: tools.map((tool) => ({
      name: tool.function.name,
      // Native OpenCode descriptions can exceed the paired protocol's 4K limit.
      // Description is advisory; preserve the exact name/schema and existing wire bound.
      description: (tool.function.description ?? tool.function.name).slice(0, 4000),
      parameters: tool.function.parameters,
    })),
  });
}

function checkedOutput(output: RemoteModelOutput, input: RemoteModelInput) {
  try {
    const value = RemoteModelOutputSchema.parse(output);
    const names = new Set(input.tools?.map((tool) => tool.name));
    const ids = new Set<string>();
    for (const call of value.toolCalls ?? []) {
      if (!names.has(call.name) || ids.has(call.id))
        throw new RemoteModelError("REMOTE_MODEL_FAILED");
      const args: unknown = JSON.parse(call.arguments);
      if (!args || typeof args !== "object" || Array.isArray(args))
        throw new RemoteModelError("REMOTE_MODEL_FAILED");
      ids.add(call.id);
    }
    return value;
  } catch {
    throw new RemoteModelError("REMOTE_MODEL_FAILED");
  }
}

function publishOutput(
  response: ServerResponse,
  model: string,
  streaming: boolean,
  value: RemoteModelOutput,
) {
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const calls = (value.toolCalls ?? []).map((call) => ({
    id: call.id,
    type: "function",
    function: { name: call.name, arguments: call.arguments },
  }));
  const finishReason = calls.length ? "tool_calls" : "stop";
  if (!streaming) {
    respond(response, 200, {
      id,
      created,
      model,
      object: "chat.completion",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: value.text,
            ...(calls.length ? { tool_calls: calls } : {}),
          },
          finish_reason: finishReason,
        },
      ],
    });
    return;
  }
  response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
  const frame = (delta: unknown, finish_reason: string | null) =>
    `data: ${JSON.stringify({
      id,
      created,
      model,
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta, finish_reason }],
    })}\n\n`;
  response.write(
    frame(
      {
        role: "assistant",
        content: value.text,
        ...(calls.length
          ? {
              tool_calls: calls.map((call, index) => ({
                index,
                id: call.id,
                type: call.type,
                function: call.function,
              })),
            }
          : {}),
      },
      null,
    ),
  );
  response.end(frame({}, finishReason) + "data: [DONE]\n\n");
}

/** Session-owned loopback adapter. It grants inference only and never executes a tool. */
export async function createRemoteInferenceServer(options: RemoteInferenceServerOptions) {
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > REQUEST_TIMEOUT_MS)
    throw new RangeError("Invalid native inference timeout");
  const token = randomBytes(32).toString("base64url");
  const requests = new Set<AbortController>();
  const queue = new RemoteInferenceQueue();
  let closed = false;
  const server = createServer({ maxHeaderSize: 8192 }, (request, response) => {
    void handle(request, response).catch((error) => {
      const code = error instanceof RemoteModelError ? error.code : "REMOTE_MODEL_FAILED";
      failure(response, code === "REMOTE_MODEL_DENIED" ? 403 : 502, code);
    });
  });
  server.requestTimeout = 180_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 1000;

  async function handle(request: IncomingMessage, response: ServerResponse) {
    // Authenticate before reading a body, looking up a model or dispatching.
    if (!hasCredential(request, token)) {
      failure(response, 401, "REMOTE_MODEL_DENIED");
      return;
    }
    if (closed || options.signal.aborted) {
      failure(response, 503, "REMOTE_MODEL_OFFLINE");
      return;
    }
    if (request.method === "GET" && request.url === "/v1/models") {
      await options.authorize();
      const models = options.models ? await options.models() : [options.model];
      if (models.length > 2000 || models.some((id) => !id || id.length > 500))
        throw new RemoteModelError("REMOTE_MODEL_DENIED");
      await options.authorize();
      if (closed || options.signal.aborted) throw new RemoteModelError("REMOTE_MODEL_OFFLINE");
      respond(response, 200, {
        object: "list",
        data: [...new Set(models)].map((id) => ({ id, object: "model", owned_by: "lyre" })),
      });
      return;
    }
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      failure(response, 404, "REMOTE_MODEL_DENIED");
      return;
    }
    await handleCompletion(request, response);
  }

  async function handleCompletion(request: IncomingMessage, response: ServerResponse) {
    if (requests.size >= MAX_PENDING_REQUESTS) {
      failure(response, 429, "REMOTE_MODEL_BUSY");
      return;
    }
    const lifetime = new AbortController();
    requests.add(lifetime);
    const timer = setTimeout(
      () => lifetime.abort(new RemoteModelError("REMOTE_MODEL_TIMEOUT")),
      timeoutMs,
    );
    let release: (() => void) | undefined;
    const abort = () => lifetime.abort();
    const onClose = () => {
      if (!response.writableEnded) abort();
    };
    options.signal.addEventListener("abort", abort, { once: true });
    response.on("close", onClose);
    request.on("aborted", abort);
    try {
      await waitForRequest(options.authorize(), lifetime.signal);
      const body = await waitForRequest(readCompletion(request, lifetime.signal), lifetime.signal);
      const models = options.models
        ? await waitForRequest(options.models(), lifetime.signal)
        : [options.model];
      if (!models.includes(body.model)) throw new RemoteModelError("REMOTE_MODEL_DENIED");
      const input = asInput(body);
      await waitForRequest(options.authorize(), lifetime.signal);
      lifetime.signal.throwIfAborted();
      release = await queue.acquire(lifetime.signal);
      // Queued work must use current authority, never the permission at admission.
      await waitForRequest(options.authorize(), lifetime.signal);
      lifetime.signal.throwIfAborted();
      const completion = options.complete(input, lifetime.signal, body.model);
      // A non-cooperative source still owns its slot after the HTTP request expires.
      // Only its actual settlement can admit the next source operation.
      const releaseSource = release;
      release = undefined;
      void completion.then(releaseSource, releaseSource);
      const value = checkedOutput(await waitForRequest(completion, lifetime.signal), input);
      if (
        (body.tool_choice === "required" || typeof body.tool_choice === "object") &&
        !value.toolCalls?.length
      )
        throw new RemoteModelError("REMOTE_MODEL_FAILED");
      await waitForRequest(options.authorize(), lifetime.signal);
      lifetime.signal.throwIfAborted();
      if (closed) throw new RemoteModelError("REMOTE_MODEL_OFFLINE");
      publishOutput(response, body.model, body.stream === true, value);
    } catch (error) {
      const code = requestFailureCode(error, lifetime.signal);
      if (lifetime.signal.aborted) response.setHeader("Connection", "close");
      failure(response, code === "REMOTE_MODEL_DENIED" ? 403 : 502, code);
    } finally {
      clearTimeout(timer);
      options.signal.removeEventListener("abort", abort);
      response.off("close", onClose);
      request.off("aborted", abort);
      requests.delete(lifetime);
      release?.();
    }
  }

  const stop = () => {
    closed = true;
    for (const request of requests) request.abort();
    server.close();
    server.closeAllConnections();
  };
  options.signal.addEventListener("abort", stop, { once: true });
  try {
    options.signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
    options.signal.throwIfAborted();
    const address = server.address();
    if (!address || typeof address === "string") throw new RemoteModelError("REMOTE_MODEL_FAILED");
    return {
      baseUrl: `http://127.0.0.1:${address.port}/v1`,
      /** Runtime-only capability; never persist or advertise this in a model catalog. */
      apiKey: token,
      cancelPending() {
        for (const request of requests) request.abort();
      },
      close() {
        options.signal.removeEventListener("abort", stop);
        stop();
      },
    };
  } catch (error) {
    options.signal.removeEventListener("abort", stop);
    stop();
    throw error;
  }
}

function requestFailureCode(error: unknown, signal: AbortSignal) {
  if (signal.aborted && signal.reason instanceof RemoteModelError) return signal.reason.code;
  if (error instanceof RemoteModelError) return error.code;
  if (signal.aborted) return "REMOTE_MODEL_CANCELED";
  if (error instanceof z.ZodError || error instanceof SyntaxError) return "REMOTE_MODEL_DENIED";
  return "REMOTE_MODEL_FAILED";
}
