import {
  RemoteModelInputSchema,
  RemoteModelOutputSchema,
  type RemoteModelInput,
} from "@getpaseo/protocol/remote-models";
import { completeCompatibleRemoteInference } from "../openai-compatible/index.js";
import { completeOpenAiRemoteInference } from "../openai/index.js";

export interface StoreInferenceEndpoint {
  kind: "compatible" | "anthropic" | "openai";
  baseUrl: string;
  modelPrefix: string;
  apiKey?: string;
  /** Only explicit primary-source evidence admits automatic model discovery. */
  catalog?: "models" | "configured";
  /** API models with signed native history use isolated JSON tool-request data. */
  toolTransport?: "native" | "json-data";
  local?: {
    provider: string;
    modelId: string;
    contextLength: number;
    nativeToolCalls?: boolean;
    temperature?: number;
    maxOutputTokens?: number;
  };
}

export interface StoreTransportRequest {
  endpoint: StoreInferenceEndpoint;
  model: string;
  signal: AbortSignal;
  assertActive(): Promise<void>;
  fetcher?: typeof fetch;
}

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 120_000;
const fail = () => new Error("SOURCE_FAILED");

// A saved compatible-server profile cannot bypass known unqualified recipients.
// Unknown custom servers retain their configured endpoint trust/qualification owner.
const WITHHELD_DOMAINS = [
  "openrouter.ai",
  "ai-gateway.vercel.sh",
  "router.huggingface.co",
  "xiaomimimo.com",
  "minimax.io",
  "minimaxi.com",
];
export function isStoreEndpointAllowed(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    const host = url.hostname.replace(/\.$/, "");
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !WITHHELD_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
    );
  } catch {
    return false;
  }
}

function assertEndpoint(endpoint: StoreInferenceEndpoint): void {
  if (!isStoreEndpointAllowed(endpoint.baseUrl)) throw fail();
  if (endpoint.kind === "openai" && endpoint.baseUrl !== "https://api.openai.com/v1") throw fail();
}

function usesJsonToolData(endpoint: StoreInferenceEndpoint): boolean {
  const host = new URL(endpoint.baseUrl).hostname.replace(/\.$/, "");
  // Saved compatible profiles may identify these services as a local provider.
  // Endpoint-owned replay requirements take precedence over saved tool flags.
  return (
    endpoint.toolTransport === "json-data" ||
    host === "api.deepseek.com" ||
    host === "generativelanguage.googleapis.com"
  );
}

function headers(endpoint: StoreInferenceEndpoint): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...authenticationHeaders(endpoint),
  };
}

function authenticationHeaders(endpoint: StoreInferenceEndpoint): Record<string, string> {
  if (endpoint.kind === "anthropic")
    return { "x-api-key": endpoint.apiKey ?? "", "anthropic-version": "2023-06-01" };
  return endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {};
}

/** Bound JSON replies and abort the reader even when an injected transport ignores abort. */
async function readJson(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw fail();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const next = await reader.read();
      signal.throwIfAborted();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_BYTES) throw fail();
      chunks.push(next.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } finally {
    signal.removeEventListener("abort", cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function requestJson(input: StoreTransportRequest, path: string, body?: unknown) {
  const signal = AbortSignal.any([input.signal, AbortSignal.timeout(TIMEOUT_MS)]);
  await input.assertActive();
  signal.throwIfAborted();
  const response = await (input.fetcher ?? fetch)(`${input.endpoint.baseUrl}/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: headers(input.endpoint),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: "error",
    signal,
  });
  const result = await readJson(response, signal);
  await input.assertActive();
  signal.throwIfAborted();
  return result;
}

export async function fetchStoreModelIds(input: StoreTransportRequest): Promise<string[]> {
  try {
    assertEndpoint(input.endpoint);
    const body = (await requestJson(input, "models")) as { data?: unknown };
    if (!body || !Array.isArray(body.data) || body.data.length > 10_000) throw fail();
    const ids = body.data.map((item: unknown) => {
      const id = item && typeof item === "object" && "id" in item ? item.id : undefined;
      if (typeof id !== "string" || !id.trim() || id.length > 500) throw fail();
      return `${input.endpoint.modelPrefix}/${id}`;
    });
    return [...new Set(ids)];
  } catch {
    throw fail(); // Never expose a provider body, endpoint exception or key.
  }
}

function anthropicMessages(input: RemoteModelInput): Record<string, unknown>[] {
  const messages: Array<{ role: string; content: Record<string, unknown>[] }> = [];
  for (const message of input.messages) {
    if (message.role === "system") continue;
    const role = message.role === "assistant" ? "assistant" : "user";
    const content: Record<string, unknown>[] = [];
    if (message.role === "tool") {
      content.push({
        type: "tool_result",
        tool_use_id: message.toolCallId,
        content: message.content,
      });
    } else {
      if (message.content) content.push({ type: "text", text: message.content });
      for (const call of message.toolCalls ?? [])
        content.push({
          type: "tool_use",
          id: call.id,
          name: call.name,
          input: JSON.parse(call.arguments),
        });
    }
    if (content.length === 0) continue;
    const previous = messages.at(-1);
    if (previous?.role === role) previous.content.push(...content);
    else messages.push({ role, content });
  }
  return messages;
}

async function completeAnthropic(input: StoreTransportRequest, request: RemoteModelInput) {
  const body = (await requestJson(input, "messages", {
    model: input.model.slice(input.endpoint.modelPrefix.length + 1),
    max_tokens: 8192,
    stream: false,
    system: request.messages
      .filter((item) => item.role === "system")
      .map((item) => item.content)
      .join("\n\n"),
    messages: anthropicMessages(request),
    ...(request.tools?.length
      ? {
          tools: request.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            input_schema: tool.parameters,
          })),
        }
      : {}),
  })) as {
    content?: unknown;
    stop_reason?: unknown;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  if (!body || !Array.isArray(body.content)) throw fail();
  let text = "";
  const toolCalls: Array<{ id: string; name: string; arguments: string }> = [];
  for (const block of body.content) {
    if (!block || typeof block !== "object") throw fail();
    if (block.type === "text" && typeof block.text === "string") text += block.text;
    else if (
      block.type === "tool_use" &&
      block.input &&
      typeof block.input === "object" &&
      !Array.isArray(block.input)
    )
      toolCalls.push({ id: block.id, name: block.name, arguments: JSON.stringify(block.input) });
    else throw fail(); // Unsupported content is never silently discarded.
  }
  if (body.stop_reason !== (toolCalls.length ? "tool_use" : "end_turn")) throw fail();
  if (!toolCalls.length && !text.trim()) throw fail();
  const result = RemoteModelOutputSchema.parse({ text, toolCalls });
  const usage = {
    ...(Number.isSafeInteger(body.usage?.input_tokens) && body.usage!.input_tokens! >= 0
      ? { inputTokens: body.usage!.input_tokens }
      : {}),
    ...(Number.isSafeInteger(body.usage?.output_tokens) && body.usage!.output_tokens! >= 0
      ? { outputTokens: body.usage!.output_tokens }
      : {}),
  };
  return { ...result, usage };
}

/** Inference only. Tool execution remains in HarnessAgentSession on this host. */
export async function completeStoreInference(
  input: StoreTransportRequest & { request: RemoteModelInput },
) {
  try {
    assertEndpoint(input.endpoint);
    const request = RemoteModelInputSchema.parse(input.request);
    if (Buffer.byteLength(JSON.stringify(request)) > 524_288) throw fail();
    if (!input.model.startsWith(`${input.endpoint.modelPrefix}/`)) throw fail();
    const modelId = input.model.slice(input.endpoint.modelPrefix.length + 1);
    const jsonToolData = usesJsonToolData(input.endpoint);
    const transportRequest = jsonToolData
      ? RemoteModelInputSchema.parse({
          messages: [{ role: "user", content: JSON.stringify(request) }],
          tools: request.tools,
        })
      : request;
    await input.assertActive();
    input.signal.throwIfAborted();
    if (input.endpoint.kind === "anthropic") return await completeAnthropic(input, request);
    // Existing transports own streaming, bounds and canonical tool-call parsing.
    // Override redirects at the last network boundary so prompts and keys cannot
    // follow a provider redirect to an undisclosed recipient.
    const fetcher: typeof fetch = async (url, init) => {
      await input.assertActive();
      input.signal.throwIfAborted();
      return (input.fetcher ?? fetch)(url, { ...init, redirect: "error" });
    };
    let usage: { inputTokens?: number; outputTokens?: number } | undefined;
    const common = {
      request: transportRequest,
      signal: input.signal,
      assertAuthorized: () => input.signal.throwIfAborted(),
      reportUsage: (next: typeof usage) => {
        usage = next;
      },
      fetcher,
    };
    const result =
      input.endpoint.kind === "openai"
        ? await completeOpenAiRemoteInference({
            ...common,
            model: modelId,
            apiKey: input.endpoint.apiKey!,
          })
        : RemoteModelOutputSchema.parse(
            JSON.parse(
              await completeCompatibleRemoteInference({
                ...common,
                baseUrl: input.endpoint.baseUrl,
                apiKey: input.endpoint.apiKey,
                modelId: input.endpoint.local?.modelId ?? modelId,
                provider: input.endpoint.local?.provider ?? "openai",
                nativeToolCalls: jsonToolData
                  ? false
                  : (input.endpoint.local?.nativeToolCalls ?? true),
                requireCompleteStop: jsonToolData,
                contextLength: input.endpoint.local?.contextLength ?? 8192,
                temperature: input.endpoint.local?.temperature,
                maxOutputTokens: input.endpoint.local?.maxOutputTokens,
                maxContentCharacters: 131_072,
              }),
            ),
          );
    await input.assertActive();
    input.signal.throwIfAborted();
    return { ...result, ...(usage ? { usage } : {}) };
  } catch {
    throw fail();
  }
}
