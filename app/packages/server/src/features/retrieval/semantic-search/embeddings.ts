import { SemanticSearchError } from "./contracts.js";

export type Embed = (
  config: { endpoint: string; model: string },
  input: string[],
  signal: AbortSignal,
) => Promise<number[][]>;
export function normalizedVector(value: unknown): number[] {
  if (
    !Array.isArray(value) ||
    value.length < 2 ||
    value.length > 2048 ||
    value.some((n) => typeof n !== "number" || !Number.isFinite(n))
  )
    throw new SemanticSearchError("SEMANTIC_SEARCH_EMBEDDING_INVALID");
  const norm = Math.hypot(...value);
  if (!Number.isFinite(norm) || norm === 0)
    throw new SemanticSearchError("SEMANTIC_SEARCH_EMBEDDING_INVALID");
  return value.map((n: number) => n / norm);
}
export function cosine(a: readonly number[], b: readonly number[]) {
  if (a.length !== b.length) throw new SemanticSearchError("SEMANTIC_SEARCH_MODEL_CHANGED");
  return a.reduce((sum, n, i) => sum + n * b[i]!, 0);
}
/** Standard OpenAI-compatible wire format, without SDK/account/global credentials. */
export const embedLocal: Embed = async (config, input, signal) => {
  const response = await fetch(config.endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.model, input, encoding_format: "float" }),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new SemanticSearchError("SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 2 * 1024 * 1024) throw new SemanticSearchError("SEMANTIC_SEARCH_PROVIDER_LIMIT");
      chunks.push(next.value);
    }
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      data?: { index: number; embedding: unknown }[];
    };
    if (!Array.isArray(parsed.data) || parsed.data.length !== input.length) throw new Error();
    const ordered = [...parsed.data].sort((a, b) => a.index - b.index);
    if (ordered.some((row, i) => row.index !== i)) throw new Error();
    const vectors = ordered.map((row) => normalizedVector(row.embedding));
    if (vectors.some((v) => v.length !== vectors[0]!.length)) throw new Error();
    return vectors;
  } catch (error) {
    if (error instanceof SemanticSearchError) throw error;
    throw new SemanticSearchError("SEMANTIC_SEARCH_PROVIDER_UNAVAILABLE");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
};

export { chunkSource } from "./chunks.js";
