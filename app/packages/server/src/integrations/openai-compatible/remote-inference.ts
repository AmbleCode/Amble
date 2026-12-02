import { RemoteModelOutputSchema, type RemoteModelInput } from "@getpaseo/protocol/remote-models";
import { z } from "zod";

export const MAX_STREAM_BYTES = 16 * 1024 * 1024;
export const LOCAL_OVERALL_TIMEOUT_MS = 170_000;
export const LOCAL_IDLE_TIMEOUT_MS = 30_000;

const OUTPUT_JSON_SCHEMA = z.toJSONSchema(RemoteModelOutputSchema, {
  target: "draft-07",
  io: "input",
});

function compatibleOutputSchema(request: RemoteModelInput) {
  const names = [...new Set((request.tools ?? []).map((tool) => tool.name))];
  // Zod's JSON Schema type leaves nested properties optional; the fixture pins
  // this generated shape while each request gets its own mutable copy.
  const schema = structuredClone(OUTPUT_JSON_SCHEMA) as unknown as {
    properties: {
      toolCalls: {
        maxItems: number;
        items: { properties: { name: { enum?: string[] } } };
      };
    };
  };
  if (names.length === 0) schema.properties.toolCalls.maxItems = 0;
  else schema.properties.toolCalls.items.properties.name.enum = names;
  return schema;
}

export type CompatibleFailureReason =
  | "timeout"
  | "output-too-large"
  | "empty-output"
  | "invalid-json";

export class CompatibleInferenceError extends Error {
  constructor(readonly reason?: CompatibleFailureReason) {
    super("COMPATIBLE_INFERENCE_FAILED");
  }
}

interface CompatibleInferenceInput {
  baseUrl: string;
  modelId: string;
  provider: string;
  /** Source-owned model capability; never selected by the borrowing client. */
  nativeToolCalls?: boolean;
  /** Inference-only JSON data still requires a successful, complete stream. */
  requireCompleteStop?: boolean;
  /** Optional generation settings saved by the source Owner. */
  temperature?: number;
  maxOutputTokens?: number;
  apiKey?: string;
  contextLength: number;
  maxContentCharacters: number;
  overallTimeoutMs?: number;
  request: RemoteModelInput;
  signal?: AbortSignal;
  assertAuthorized(): void;
  reportUsage?(usage: { inputTokens?: number; outputTokens?: number }): void;
  fetcher?: typeof fetch;
}

function reportedUsage(
  value: unknown,
): { inputTokens?: number; outputTokens?: number } | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const counts = value as Record<string, unknown>;
  const inputTokens = counts.prompt_tokens;
  const outputTokens = counts.completion_tokens;
  const reported = {
    ...(typeof inputTokens === "number" && Number.isSafeInteger(inputTokens) && inputTokens >= 0
      ? { inputTokens }
      : {}),
    ...(typeof outputTokens === "number" && Number.isSafeInteger(outputTokens) && outputTokens >= 0
      ? { outputTokens }
      : {}),
  };
  return Object.keys(reported).length ? reported : undefined;
}

function requestBody(input: CompatibleInferenceInput): string {
  const nativeTools = usesNativeTools(input);
  const nativeSettings = nativeTools
    ? {
        tools: input.request.tools!.map((tool) => ({
          type: "function",
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        })),
        tool_choice: "auto",
      }
    : {};
  const formatSettings =
    !nativeTools && ["ollama", "lmstudio"].includes(input.provider)
      ? {
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "remote_model_output",
              strict: true,
              schema: compatibleOutputSchema(input.request),
            },
          },
        }
      : {};
  return JSON.stringify({
    model: input.modelId,
    stream: true,
    stream_options: { include_usage: true },
    ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
    ...(input.maxOutputTokens !== undefined ? { max_tokens: input.maxOutputTokens } : {}),
    ...nativeSettings,
    ...formatSettings,
    messages: [
      ...(!nativeTools
        ? [
            {
              role: "system",
              content: `Return exactly one JSON object with schema {"text":"string","toolCalls":[{"id":"string","name":"string","arguments":"JSON encoded string"}]}. Tool requests are data for the caller; do not execute tools. Available tool schemas: ${JSON.stringify(input.request.tools ?? [])}`,
            },
          ]
        : []),
      ...input.request.messages.map((message) => ({
        role: message.role,
        content: message.content,
        ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}),
        ...(message.toolCalls
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: "function",
                function: { name: call.name, arguments: call.arguments },
              })),
            }
          : {}),
      })),
    ],
    // Ollama's /v1 endpoint ignores options.num_ctx. This is a best-effort hint.
    ...(input.provider === "ollama" ? { options: { num_ctx: input.contextLength } } : {}),
  });
}

function usesNativeTools(input: CompatibleInferenceInput): boolean {
  const supported =
    input.nativeToolCalls ?? ["ollama", "lmstudio", "llamacpp"].includes(input.provider);
  return supported && (input.request.tools?.length ?? 0) > 0;
}

interface NativeToolCallParts {
  id: string;
  name: string;
  arguments: string;
}

const MAX_NATIVE_CALLS = 32;
const MAX_NATIVE_NAME_CHARS = 500;
const MAX_NATIVE_ARGUMENT_CHARS = 131_072;
const MAX_NATIVE_TEXT_CHARS = 131_072;
const NativeToolDeltaSchema = z
  .object({
    index: z
      .number()
      .int()
      .min(0)
      .max(MAX_NATIVE_CALLS - 1),
    id: z.string().optional(),
    type: z.literal("function").optional(),
    function: z
      .object({ name: z.string().optional(), arguments: z.string().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

function appendNativeToolDeltas(value: unknown, calls: Map<number, NativeToolCallParts>): void {
  if (!Array.isArray(value)) throw new CompatibleInferenceError("invalid-json");
  const seen = new Set<number>();
  for (const part of value) {
    const parsed = NativeToolDeltaSchema.safeParse(part);
    if (!parsed.success) throw new CompatibleInferenceError("invalid-json");
    const delta = parsed.data;
    const index = delta.index;
    if (seen.has(index)) throw new CompatibleInferenceError("invalid-json");
    seen.add(index);
    const current = calls.get(index) ?? { id: "", name: "", arguments: "" };
    current.id += delta.id ?? "";
    current.name += delta.function?.name ?? "";
    current.arguments += delta.function?.arguments ?? "";
    if (
      current.id.length > MAX_NATIVE_NAME_CHARS ||
      current.name.length > MAX_NATIVE_NAME_CHARS ||
      current.arguments.length > MAX_NATIVE_ARGUMENT_CHARS
    )
      throw new CompatibleInferenceError("output-too-large");
    calls.set(index, current);
    if (calls.size > MAX_NATIVE_CALLS) throw new CompatibleInferenceError("output-too-large");
  }
}

function nativeOutput(text: string, calls: Map<number, NativeToolCallParts>): string {
  const ids = new Set<string>();
  const toolCalls = [...calls.entries()]
    .sort(([left], [right]) => left - right)
    .map(([index, call]) => {
      if (index >= calls.size || !call.id || !call.name || !call.arguments || ids.has(call.id))
        throw new CompatibleInferenceError("invalid-json");
      ids.add(call.id);
      try {
        const args: unknown = JSON.parse(call.arguments);
        if (!args || typeof args !== "object" || Array.isArray(args))
          throw new CompatibleInferenceError("invalid-json");
      } catch {
        throw new CompatibleInferenceError("invalid-json");
      }
      return call;
    });
  const value = { text, toolCalls };
  if (!RemoteModelOutputSchema.safeParse(value).success)
    throw new CompatibleInferenceError("output-too-large");
  return JSON.stringify(value);
}

interface StreamDelta {
  content?: unknown;
  reasoning?: unknown;
  reasoning_content?: unknown;
  tool_calls?: unknown;
  function_call?: unknown;
  refusal?: unknown;
}

interface StreamChoice {
  delta?: StreamDelta;
  finish_reason?: unknown;
}

interface StreamState {
  output: string;
  started: boolean;
  done: boolean;
  nativeFinishReason?: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  nativeTools: boolean;
  nativeCalls: Map<number, NativeToolCallParts>;
}

function parseStreamFrame(data: string): { choices?: StreamChoice[]; usage?: unknown } {
  try {
    return JSON.parse(data) as { choices?: StreamChoice[]; usage?: unknown };
  } catch {
    throw new CompatibleInferenceError("invalid-json");
  }
}

function acceptNativeFinish(choice: StreamChoice, state: StreamState): void {
  if (choice.finish_reason === undefined || choice.finish_reason === null) return;
  if (typeof choice.finish_reason !== "string" || state.nativeFinishReason !== undefined)
    throw new CompatibleInferenceError("invalid-json");
  state.nativeFinishReason = choice.finish_reason;
}

function consumeDelta(
  delta: StreamDelta,
  input: CompatibleInferenceInput,
  state: StreamState,
): void {
  if (
    input.requireCompleteStop &&
    ((!state.nativeTools && delta.tool_calls !== undefined) ||
      delta.function_call !== undefined ||
      (delta.refusal !== undefined && delta.refusal !== null && delta.refusal !== ""))
  )
    throw new CompatibleInferenceError("invalid-json");
  if (state.nativeTools && delta.tool_calls !== undefined) {
    appendNativeToolDeltas(delta.tool_calls, state.nativeCalls);
    state.started = true;
  }
  if (delta.content !== undefined && delta.content !== null) {
    if (typeof delta.content !== "string") throw new CompatibleInferenceError("invalid-json");
    state.output += delta.content;
    const limit = state.nativeTools
      ? Math.min(input.maxContentCharacters, MAX_NATIVE_TEXT_CHARS)
      : input.maxContentCharacters;
    if (state.output.length > limit) throw new CompatibleInferenceError("output-too-large");
    state.started = true;
  }
  if (typeof delta.reasoning === "string" || typeof delta.reasoning_content === "string")
    state.started = true;
}

function consumeStreamLine(
  line: string,
  input: CompatibleInferenceInput,
  state: StreamState,
): void {
  if (!line.startsWith("data:")) return;
  const data = line.slice(5).trim();
  const strictCompletion = state.nativeTools || input.requireCompleteStop;
  if (strictCompletion && state.done) throw new CompatibleInferenceError("invalid-json");
  if (data === "[DONE]") {
    state.done = true;
    return;
  }
  const frame = parseStreamFrame(data);
  if (Array.isArray(frame?.choices) && frame.choices.length === 0)
    state.usage = reportedUsage(frame.usage);
  if (strictCompletion && state.nativeFinishReason !== undefined && frame?.choices?.length)
    throw new CompatibleInferenceError("invalid-json");
  const choice = frame?.choices?.[0];
  if (!choice) return;
  if (choice.delta) consumeDelta(choice.delta, input, state);
  if (strictCompletion) acceptNativeFinish(choice, state);
}

function finishStream(
  state: StreamState,
  pending: string,
  input: CompatibleInferenceInput,
): { output: string; usage?: { inputTokens?: number; outputTokens?: number } } {
  const strictCompletion = state.nativeTools || input.requireCompleteStop;
  if (!state.done && pending.trim()) consumeStreamLine(pending.trim(), input, state);
  if (strictCompletion && state.done && pending.trim())
    throw new CompatibleInferenceError("invalid-json");
  input.assertAuthorized();
  if (input.signal?.aborted) throw new CompatibleInferenceError();
  if (
    strictCompletion &&
    (!state.done ||
      state.nativeFinishReason !== (state.nativeCalls.size > 0 ? "tool_calls" : "stop"))
  )
    throw new CompatibleInferenceError("invalid-json");
  if (!state.output.trim() && (!state.nativeTools || state.nativeCalls.size === 0))
    throw new CompatibleInferenceError("empty-output");
  return {
    output: state.nativeTools ? nativeOutput(state.output, state.nativeCalls) : state.output,
    ...(state.usage ? { usage: state.usage } : {}),
  };
}

async function readStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  input: CompatibleInferenceInput,
  wait: <T>(promise: Promise<T>) => Promise<T>,
  onOutputChunk: () => void,
): Promise<{ output: string; usage?: { inputTokens?: number; outputTokens?: number } }> {
  const decoder = new TextDecoder();
  let pending = "";
  let bytes = 0;
  const state: StreamState = {
    output: "",
    started: false,
    done: false,
    nativeTools: usesNativeTools(input),
    nativeCalls: new Map(),
  };
  while (true) {
    input.assertAuthorized();
    const next = await wait(reader.read());
    input.assertAuthorized();
    if (next.done) break;
    bytes += next.value.byteLength;
    if (bytes > MAX_STREAM_BYTES) throw new CompatibleInferenceError("output-too-large");
    pending += decoder.decode(next.value, { stream: true });
    let newline = pending.indexOf("\n");
    while (newline !== -1) {
      consumeStreamLine(pending.slice(0, newline).trimEnd(), input, state);
      pending = pending.slice(newline + 1);
      newline = pending.indexOf("\n");
    }
    if (state.done) break;
    if (state.started) onOutputChunk();
  }
  return finishStream(state, pending, input);
}

/** The saved source-host profile is the only authority for the endpoint and key. */
export async function completeCompatibleRemoteInference(
  input: CompatibleInferenceInput,
): Promise<string> {
  input.assertAuthorized();
  const lifetime = new AbortController();
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const abort = () => lifetime.abort();
  input.signal?.addEventListener("abort", abort, { once: true });
  const overallTimer = setTimeout(() => {
    timedOut = true;
    abort();
  }, input.overallTimeoutMs ?? LOCAL_OVERALL_TIMEOUT_MS);
  const aborted = new Promise<never>((_, reject) => {
    lifetime.signal.addEventListener(
      "abort",
      () => reject(new CompatibleInferenceError(timedOut ? "timeout" : undefined)),
      { once: true },
    );
  });
  const wait = <T>(promise: Promise<T>): Promise<T> => Promise.race([promise, aborted]);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    if (input.signal?.aborted) throw new CompatibleInferenceError();
    const url = `${input.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const response = await wait(
      (input.fetcher ?? fetch)(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(input.apiKey ? { Authorization: `Bearer ${input.apiKey}` } : {}),
        },
        body: requestBody(input),
        signal: lifetime.signal,
      }),
    );
    if (!response.ok || !response.body) throw new CompatibleInferenceError();
    reader = response.body.getReader();
    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        timedOut = true;
        abort();
      }, LOCAL_IDLE_TIMEOUT_MS);
    };
    const result = await readStream(reader, input, wait, resetIdle);
    input.assertAuthorized();
    if (input.signal?.aborted) throw new CompatibleInferenceError();
    if (result.usage) input.reportUsage?.(result.usage);
    return result.output;
  } catch (error) {
    if (error instanceof CompatibleInferenceError) throw error;
    // Provider messages, response bodies, and endpoint details never cross this boundary.
    throw new CompatibleInferenceError(timedOut ? "timeout" : undefined);
  } finally {
    clearTimeout(overallTimer);
    if (idleTimer) clearTimeout(idleTimer);
    input.signal?.removeEventListener("abort", abort);
    lifetime.abort();
    if (reader) void reader.cancel().catch(() => undefined);
  }
}
