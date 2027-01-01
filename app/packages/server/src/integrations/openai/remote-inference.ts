import {
  RemoteModelOutputSchema,
  type RemoteModelInput,
  type RemoteModelOutput,
} from "@getpaseo/protocol/remote-models";

const RESPONSES_URL = "https://api.openai.com/v1/responses";
const MAX_RESPONSE_BYTES = 262_144;
const TIMEOUT_MS = 120_000;

async function readBounded(response: Response): Promise<unknown> {
  if (!response.body) throw new Error("OPENAI_REMOTE_EMPTY");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let complete = false;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) {
        complete = true;
        break;
      }
      size += next.value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new Error("OPENAI_REMOTE_LARGE");
      chunks.push(next.value);
    }
  } finally {
    if (!complete) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

function outputText(body: unknown): string {
  if (!body || typeof body !== "object") throw new Error("OPENAI_REMOTE_INVALID");
  const record = body as { output?: unknown; output_text?: unknown };
  if (typeof record.output_text === "string") return record.output_text;
  if (!Array.isArray(record.output)) throw new Error("OPENAI_REMOTE_INVALID");
  const parts = record.output.flatMap((item) => {
    const content = item && typeof item === "object" && "content" in item ? item.content : null;
    return Array.isArray(content)
      ? content
          .filter(
            (part): part is { type: string; text: string } =>
              !!part &&
              typeof part === "object" &&
              part.type === "output_text" &&
              typeof part.text === "string",
          )
          .map((part) => part.text)
      : [];
  });
  if (parts.length === 0) throw new Error("OPENAI_REMOTE_INVALID");
  return parts.join("");
}

function reportedUsage(body: unknown): { inputTokens?: number; outputTokens?: number } | undefined {
  const reported = body && typeof body === "object" && "usage" in body ? body.usage : undefined;
  if (!reported || typeof reported !== "object") return undefined;
  const counts = reported as { input_tokens?: unknown; output_tokens?: unknown };
  const usage = {
    ...(typeof counts.input_tokens === "number" &&
    Number.isSafeInteger(counts.input_tokens) &&
    counts.input_tokens >= 0
      ? { inputTokens: counts.input_tokens }
      : {}),
    ...(typeof counts.output_tokens === "number" &&
    Number.isSafeInteger(counts.output_tokens) &&
    counts.output_tokens >= 0
      ? { outputTokens: counts.output_tokens }
      : {}),
  };
  return Object.keys(usage).length ? usage : undefined;
}

export async function completeOpenAiRemoteInference(input: {
  apiKey: string;
  model: string;
  effort?: string;
  request: RemoteModelInput;
  images?: readonly { mimeType: string; data: string }[];
  signal?: AbortSignal;
  assertAuthorized(): void;
  reportUsage?(usage: { inputTokens?: number; outputTokens?: number }): void;
  fetcher?: typeof fetch;
}): Promise<RemoteModelOutput> {
  input.assertAuthorized();
  const lifetime = new AbortController();
  const abort = () => lifetime.abort();
  input.signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, TIMEOUT_MS);
  try {
    if (input.signal?.aborted) throw new Error("OPENAI_REMOTE_CANCELED");
    const response = await (input.fetcher ?? fetch)(RESPONSES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        ...(input.effort ? { reasoning: { effort: input.effort } } : {}),
        input: [
          {
            role: "developer",
            content:
              "Return only a JSON object with text and toolCalls. toolCalls are requests for the caller to handle; do not execute tools.",
          },
          {
            role: "user",
            content: input.images?.length
              ? [
                  { type: "input_text", text: JSON.stringify(input.request) },
                  ...input.images.map((image) => ({
                    type: "input_image",
                    image_url: `data:${image.mimeType};base64,${image.data}`,
                  })),
                ]
              : JSON.stringify(input.request),
          },
        ],
        tools: [],
        tool_choice: "none",
        store: false,
      }),
      signal: lifetime.signal,
    });
    if (!response.ok) throw new Error("OPENAI_REMOTE_HTTP");
    const body = await readBounded(response);
    input.assertAuthorized();
    if (input.signal?.aborted || lifetime.signal.aborted) throw new Error("OPENAI_REMOTE_CANCELED");
    const output = RemoteModelOutputSchema.parse(JSON.parse(outputText(body)));
    const usage = reportedUsage(body);
    if (usage) input.reportUsage?.(usage);
    return output;
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", abort);
    lifetime.abort();
  }
}
