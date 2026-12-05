/** The user's Ollama daemon downloads model blobs. The feature supplies its fixed
 * loopback endpoint; no client-supplied URL or shell command reaches this adapter. */
export interface PinnedOllamaModel {
  id: string;
  name: string;
  digest: string;
  downloadBytes: number;
  license: string;
}

export interface OllamaPullProgress {
  status: string;
  completedBytes: number;
  totalBytes: number;
}

const MAX_LINE_BYTES = 16 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;

async function boundedText(response: Response, signal: AbortSignal): Promise<string> {
  if (!response.body || Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES)
    throw new Error("LOCAL_MODEL_DIGEST_UNVERIFIED");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_RESPONSE_BYTES) throw new Error("LOCAL_MODEL_DIGEST_UNVERIFIED");
      chunks.push(next.value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function loopbackEndpoint(input: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("LOCAL_MODEL_ENDPOINT_INVALID");
  }
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("LOCAL_MODEL_ENDPOINT_INVALID");
  return url.origin;
}

function validPin(model: PinnedOllamaModel): boolean {
  return (
    /^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$/i.test(model.name) &&
    /^sha256:[a-f0-9]{64}$/.test(model.digest) &&
    Number.isSafeInteger(model.downloadBytes) &&
    model.downloadBytes > 0 &&
    model.license.length > 0
  );
}

function progressLine(line: string): OllamaPullProgress {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    throw new Error("LOCAL_MODEL_PULL_RESPONSE");
  }
  if (!value || typeof value !== "object") throw new Error("LOCAL_MODEL_PULL_RESPONSE");
  const record = value as Record<string, unknown>;
  if (typeof record.error === "string") throw new Error("LOCAL_MODEL_PULL_FAILED");
  if (typeof record.status !== "string" || record.status.length > 200)
    throw new Error("LOCAL_MODEL_PULL_RESPONSE");
  const completed = record.completed ?? 0;
  const total = record.total ?? 0;
  if (
    typeof completed !== "number" ||
    typeof total !== "number" ||
    !Number.isSafeInteger(completed) ||
    !Number.isSafeInteger(total) ||
    completed < 0 ||
    total < 0 ||
    (completed > total && total !== 0)
  )
    throw new Error("LOCAL_MODEL_PULL_RESPONSE");
  const status =
    record.status === "success"
      ? "success"
      : record.status.startsWith("pulling ")
        ? "Downloading model…"
        : record.status.startsWith("verifying ")
          ? "Verifying model…"
          : "Preparing model…";
  return { status, completedBytes: completed, totalBytes: total };
}

/** Pull a reviewed tag, then verify the daemon reports the expected full digest.
 * A changed upstream tag is rejected rather than silently becoming a new model. */
export async function pullPinnedOllamaModel(
  model: PinnedOllamaModel,
  options: {
    endpoint: string;
    signal: AbortSignal;
    fetcher?: typeof fetch;
    onProgress?: (progress: OllamaPullProgress) => void;
  },
): Promise<void> {
  if (!validPin(model)) throw new Error("LOCAL_MODEL_PIN_INVALID");
  const endpoint = loopbackEndpoint(options.endpoint);
  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher(`${endpoint}/api/pull`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: model.name, stream: true }),
    signal: options.signal,
    redirect: "error",
  });
  if (!response.ok || !response.body) throw new Error("LOCAL_MODEL_PULL_FAILED");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  let received = 0;
  let sawSuccess = false;
  try {
    while (true) {
      options.signal.throwIfAborted();
      const next = await reader.read();
      if (next.done) break;
      received += next.value.byteLength;
      if (received > MAX_RESPONSE_BYTES) throw new Error("LOCAL_MODEL_PULL_RESPONSE");
      pending += decoder.decode(next.value, { stream: true });
      let newline = pending.indexOf("\n");
      while (newline >= 0) {
        const line = pending.slice(0, newline).trim();
        if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw new Error("LOCAL_MODEL_PULL_RESPONSE");
        pending = pending.slice(newline + 1);
        if (line) {
          const progress = progressLine(line);
          sawSuccess ||= progress.status === "success";
          options.onProgress?.(progress);
        }
        newline = pending.indexOf("\n");
      }
      if (Buffer.byteLength(pending) > MAX_LINE_BYTES) throw new Error("LOCAL_MODEL_PULL_RESPONSE");
    }
    pending += decoder.decode();
    if (pending.trim()) {
      const progress = progressLine(pending.trim());
      sawSuccess ||= progress.status === "success";
      options.onProgress?.(progress);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  options.signal.throwIfAborted();
  if (!sawSuccess) throw new Error("LOCAL_MODEL_PULL_INCOMPLETE");
  if (!(await hasPinnedOllamaModel(model, options))) throw new Error("LOCAL_MODEL_DIGEST_MISMATCH");
}

/** Read-only reuse check for a previously verified tag after Amble restarts. */
export async function hasPinnedOllamaModel(
  model: PinnedOllamaModel,
  options: { endpoint: string; signal: AbortSignal; fetcher?: typeof fetch },
): Promise<boolean> {
  if (!validPin(model)) throw new Error("LOCAL_MODEL_PIN_INVALID");
  const endpoint = loopbackEndpoint(options.endpoint);
  const fetcher = options.fetcher ?? fetch;
  const tags = await fetcher(`${endpoint}/api/tags`, {
    method: "GET",
    signal: options.signal,
    redirect: "error",
  });
  if (!tags.ok) throw new Error("LOCAL_MODEL_DIGEST_UNVERIFIED");
  const body = await boundedText(tags, options.signal);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error("LOCAL_MODEL_DIGEST_UNVERIFIED");
  }
  const models = (parsed as { models?: unknown })?.models;
  // /api/tags documents a bare 64-character digest; older versions may include
  // the sha256: prefix. Both must equal the complete pinned manifest digest.
  const expectedDigest = model.digest.slice("sha256:".length);
  return (
    Array.isArray(models) &&
    models.some(
      (entry: unknown) =>
        !!entry &&
        typeof entry === "object" &&
        (entry as { name?: unknown }).name === model.name &&
        ((entry as { digest?: unknown }).digest === expectedDigest ||
          (entry as { digest?: unknown }).digest === model.digest),
    )
  );
}
