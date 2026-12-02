/** Shared bounded transport and formatting for on-demand context readers. */
export type ContextReadErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "unreachable"
  | "invalid_response";

export class ContextReadError extends Error {
  constructor(
    public readonly code: ContextReadErrorCode,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ContextReadError";
  }
}

export interface ContextEntry {
  id: string;
  author: string;
  timestamp: string;
  text: string;
}

export interface ReadContext {
  title: string;
  markdown: string;
  messageCount: number;
  truncated: boolean;
}

/** Callers supply a fixed provider API endpoint, never the pasted link. */
export async function readContextJson(input: {
  provider: string;
  url: string;
  authorization: string;
  /** Adapter-owned version, media type and client identification headers. */
  headers?: Record<string, string>;
  rateLimitOnForbidden?: boolean;
  body?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** GraphQL providers can encode typed errors in HTTP 400 responses. */
  allowGraphqlBadRequest?: boolean;
}): Promise<unknown> {
  const timeout = AbortSignal.timeout(15_000);
  const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
  let response: Response | undefined;
  try {
    signal.throwIfAborted();
    response = await (input.fetchImpl ?? fetch)(input.url, {
      method: input.body === undefined ? "GET" : "POST",
      headers: {
        accept: "application/json",
        ...input.headers,
        authorization: input.authorization,
        ...(input.body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(input.body === undefined ? {} : { body: input.body }),
      redirect: "error",
      signal,
    });
    rejectHttpError(response, input.provider, input.rateLimitOnForbidden);
    if (
      (!response.ok && !(input.allowGraphqlBadRequest && response.status === 400)) ||
      !response.body
    ) {
      throw new ContextReadError(
        "invalid_response",
        `${input.provider} returned an unexpected response.`,
        response.status,
      );
    }
    const payload = await readBoundedJson(response.body, input.provider, signal);
    if (!response.ok && !hasGraphqlErrors(payload)) {
      throw new ContextReadError(
        "invalid_response",
        `${input.provider} returned an unexpected error response.`,
      );
    }
    return payload;
  } catch (error) {
    if (input.signal?.aborted) throw input.signal.reason;
    if (error instanceof ContextReadError) throw error;
    throw new ContextReadError("unreachable", `${input.provider} could not be reached. Try again.`);
  } finally {
    if (response?.body && !response.body.locked) {
      // A custom stream's cancellation hook can stall too. Cleanup must not delay denial.
      void response.body.cancel().catch(() => undefined);
    }
  }
}

function hasGraphqlErrors(payload: unknown): boolean {
  if (!payload || typeof payload !== "object" || !("errors" in payload)) return false;
  return Array.isArray(payload.errors) && payload.errors.length > 0;
}

/** Preserve the first (linked) entry before applying the output budget. */
export function formatReadContext(input: {
  title: string;
  notice: string;
  entries: ContextEntry[];
  truncated: boolean;
}): ReadContext {
  const title = input.title.slice(0, 300);
  const header = `${title}\n\n${input.notice}\n\n`;
  const footer = "\n\n_Context was truncated to fit the read limit._";
  let available = 40_000 - header.length - footer.length;
  let truncated = input.truncated || title !== input.title;
  const selected: { entry: ContextEntry; block: string }[] = [];
  for (const entry of input.entries) {
    const author = entry.author.slice(0, 150).replace(/[\r\n]/gu, " ");
    const text = entry.text.slice(0, 4_000);
    if (text !== entry.text || author !== entry.author) truncated = true;
    const block = `**${author}** (${entry.timestamp.slice(0, 40)}) [${entry.id.slice(0, 80)}]:\n${text}\n\n`;
    if (selected.length >= 50 || block.length > available) {
      truncated = true;
      continue;
    }
    selected.push({ entry, block });
    available -= block.length;
  }
  selected.sort((a, b) => Date.parse(a.entry.timestamp) - Date.parse(b.entry.timestamp));
  return {
    title,
    markdown:
      header +
      selected
        .map(({ block }) => block)
        .join("")
        .trimEnd() +
      (truncated ? footer : ""),
    messageCount: selected.length,
    truncated,
  };
}

async function readBoundedJson(
  body: ReadableStream<Uint8Array>,
  provider: string,
  signal: AbortSignal,
): Promise<unknown> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  // Stream cancellation closes pending reads before awaiting the source's cancel hook.
  const onAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1_048_576) {
        throw new ContextReadError("invalid_response", `${provider} returned too much data.`);
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ContextReadError("invalid_response", `${provider} returned invalid JSON.`);
  }
}

function rejectHttpError(response: Response, provider: string, rateLimitOnForbidden = false): void {
  if (
    rateLimitOnForbidden &&
    response.status === 403 &&
    (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after"))
  ) {
    throw new ContextReadError(
      "rate_limited",
      `${provider} rate-limited this request. Wait before trying again.`,
      response.status,
    );
  }
  const errors: Partial<Record<number, [ContextReadErrorCode, string]>> = {
    401: ["unauthorized", "rejected the saved credential. Replace it in Settings → Integrations."],
    403: ["forbidden", "denied access. Check the credential's read permissions and membership."],
    404: ["not_found", "could not find the linked conversation, or it is not accessible."],
    429: ["rate_limited", "rate-limited this request. Wait before trying again."],
  };
  const failure = errors[response.status];
  if (failure) throw new ContextReadError(failure[0], `${provider} ${failure[1]}`, response.status);
}
