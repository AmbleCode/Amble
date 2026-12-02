import type { SemanticSearchInput } from "@getpaseo/protocol/semantic-search";
import {
  SemanticSearchError,
  type SemanticSearchAccess,
  type SemanticPassage,
} from "./contracts.js";
import { chunkSource, cosine, normalizedVector, type Embed } from "./embeddings.js";
import { sourcePassage } from "./chunks.js";
import { declarationSpans } from "./declarations.js";
import { rankCandidates, type RankCandidate } from "./ranking.js";
import { authorize, currentRevision, readSource } from "./source.js";
import { assertDimensions, MAX_CHUNKS, MAX_FILES, type Stored } from "./state.js";

type FileRecord = Stored["files"][number];
type Source = Awaited<ReturnType<typeof readSource>>;
type RetrievalRequest = Extract<SemanticSearchInput, { action: "search" | "resolve" }>;
interface OperationContext {
  access: SemanticSearchAccess;
  previous: Stored;
  allowed: string[];
  signal: AbortSignal;
  embedding: Embed;
}
interface IndexProgress {
  files: Stored["files"];
  chunks: number;
  bytes: number;
  skipped: number;
  limited: boolean;
}
async function embedFileChunks(
  context: OperationContext,
  file: string,
  source: Source,
  passages: ReturnType<typeof chunkSource>,
) {
  const { access, previous, signal, embedding } = context;
  const chunks: FileRecord["chunks"] = [];
  for (let offset = 0; offset < passages.length; offset += 8) {
    await authorize(access, signal, file);
    if ((await currentRevision(access, file, signal)) !== source.revision)
      throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
    const batch = passages.slice(offset, offset + 8);
    const vectors = await embedding(
      { endpoint: previous.endpoint, model: previous.model },
      batch.map((passage) =>
        passage.context ? `Declaration: ${passage.context}\n${passage.text}` : passage.text,
      ),
      signal,
    );
    await authorize(access, signal, file);
    if (vectors.length !== batch.length)
      throw new SemanticSearchError("SEMANTIC_SEARCH_EMBEDDING_INVALID");
    batch.forEach((passage, index) =>
      chunks.push({
        line: passage.line,
        endLine: passage.endLine,
        vector: normalizedVector(vectors[index]),
      }),
    );
  }
  return chunks;
}
async function indexFile(context: OperationContext, file: string, progress: IndexProgress) {
  const { access, previous, signal } = context;
  const source = await readSource(
    access,
    file,
    signal,
    Math.min(65536, 4 * 1024 * 1024 - progress.bytes),
  );
  progress.bytes += source.size;
  const old = previous.files.find(
    (entry) => entry.path === file && entry.revision === source.revision,
  );
  const spans = await declarationSpans(file, source.text, signal);
  const passages = chunkSource(source.text, spans);
  if (source.text.split(/\r?\n/).some((line) => line.length > 3000)) progress.limited = true;
  const admitted = passages.slice(0, MAX_CHUNKS - progress.chunks);
  if (passages.length !== admitted.length) progress.limited = true;
  await authorize(access, signal, file);
  if ((await currentRevision(access, file, signal)) !== source.revision)
    throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
  if (
    old &&
    old.chunks.length === admitted.length &&
    old.chunks.every(
      (chunk, index) =>
        chunk.line === admitted[index]!.line && chunk.endLine === admitted[index]!.endLine,
    )
  ) {
    progress.files.push(old);
    progress.chunks += old.chunks.length;
    return;
  }
  const chunks = await embedFileChunks(context, file, source, admitted);
  if ((await currentRevision(access, file, signal)) !== source.revision)
    throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
  if (chunks.length) {
    progress.files.push({ path: file, revision: source.revision, chunks });
    progress.chunks += chunks.length;
  }
}
function atIndexLimit(progress: IndexProgress) {
  return (
    progress.files.length >= MAX_FILES ||
    progress.chunks >= MAX_CHUNKS ||
    progress.bytes >= 4 * 1024 * 1024
  );
}
export async function buildProjectIndex(context: OperationContext): Promise<Stored> {
  const progress: IndexProgress = { files: [], chunks: 0, bytes: 0, skipped: 0, limited: false };
  for (const file of context.allowed) {
    if (atIndexLimit(progress)) {
      progress.limited = true;
      break;
    }
    try {
      await indexFile(context, file, progress);
    } catch (error) {
      await authorize(context.access, context.signal);
      if (
        error instanceof SemanticSearchError &&
        [
          "SEMANTIC_SEARCH_SOURCE_UNAVAILABLE",
          "SEMANTIC_SEARCH_SOURCE_CHANGED",
          "SEMANTIC_SEARCH_DENIED",
        ].includes(error.code)
      ) {
        progress.skipped++;
        continue;
      }
      throw error;
    }
  }
  await authorize(context.access, context.signal);
  assertDimensions(progress.files);
  return {
    ...context.previous,
    enabled: true,
    files: progress.files,
    skipped: progress.skipped,
    limited: progress.limited,
  };
}
async function freshFiles(context: OperationContext) {
  const admitted = new Set(context.allowed);
  const files: Stored["files"] = [];
  for (const file of context.previous.files) {
    try {
      if (
        admitted.has(file.path) &&
        (await currentRevision(context.access, file.path, context.signal)) === file.revision
      )
        files.push(file);
    } catch {
      await authorize(context.access, context.signal);
    }
  }
  return files;
}
async function readPassage(
  context: OperationContext,
  ref: Pick<SemanticPassage, "path" | "revision" | "line" | "endLine">,
  score: number,
  snapshots?: Map<string, Source>,
): Promise<SemanticPassage> {
  await authorize(context.access, context.signal, ref.path);
  const source =
    snapshots?.get(ref.path) ?? (await readSource(context.access, ref.path, context.signal));
  if (source.revision !== ref.revision)
    throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
  const passage = sourcePassage(source.text, ref.line, ref.endLine);
  if (!passage) throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
  return { path: ref.path, revision: source.revision, ...passage, score };
}
async function searchPassages(
  context: OperationContext,
  files: Stored["files"],
  request: Extract<RetrievalRequest, { action: "search" }>,
) {
  if (request.mode === "exact" || request.mode === "hybrid")
    return hybridPassages(context, files, request);
  const { access, previous, signal } = context;
  await authorize(access, signal);
  const vectors = await context.embedding(
    { endpoint: previous.endpoint, model: previous.model },
    [request.query],
    signal,
  );
  await authorize(access, signal);
  const query = normalizedVector(vectors[0]);
  const ranked = files
    .flatMap((file) =>
      file.chunks.map((chunk) => ({
        ...chunk,
        path: file.path,
        revision: file.revision,
        score: cosine(query, chunk.vector),
      })),
    )
    .sort(
      (first, second) =>
        second.score - first.score ||
        first.path.localeCompare(second.path) ||
        first.line - second.line,
    )
    .slice(0, request.limit ?? 12);
  const results: SemanticPassage[] = [];
  for (const result of ranked) {
    const passage = await readPassage(context, result, result.score);
    results.push(request.mode ? { ...passage, match: "semantic" } : passage);
  }
  return results;
}
async function lexicalCandidates(context: OperationContext, files: Stored["files"]) {
  const snapshots = new Map<string, Source>();
  const candidates: RankCandidate[] = [];
  let bytes = 0;
  for (const file of files) {
    if (bytes >= 4 * 1024 * 1024) throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_LIMIT");
    const source = await readSource(
      context.access,
      file.path,
      context.signal,
      Math.min(65536, 4 * 1024 * 1024 - bytes),
    );
    bytes += source.size;
    if (source.revision !== file.revision)
      throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
    snapshots.set(file.path, source);
    for (const chunk of file.chunks) {
      const passage = sourcePassage(source.text, chunk.line, chunk.endLine);
      if (!passage) throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
      candidates.push({ ...chunk, path: file.path, revision: file.revision, text: passage.text });
    }
  }
  return { snapshots, candidates };
}
async function hybridPassages(
  context: OperationContext,
  files: Stored["files"],
  request: Extract<RetrievalRequest, { action: "search" }>,
) {
  const mode = request.mode === "exact" ? "exact" : "hybrid";
  let vector: number[] | undefined;
  if (mode === "hybrid") {
    await authorize(context.access, context.signal);
    const vectors = await context.embedding(
      { endpoint: context.previous.endpoint, model: context.previous.model },
      [request.query],
      context.signal,
    );
    await authorize(context.access, context.signal);
    vector = normalizedVector(vectors[0]);
  }
  const { snapshots, candidates } = await lexicalCandidates(context, files);
  const ranked = rankCandidates(candidates, request.query, mode, vector).slice(
    0,
    request.limit ?? 12,
  );
  const results: SemanticPassage[] = [];
  for (const result of ranked)
    results.push({
      ...(await readPassage(context, result, result.score, snapshots)),
      match: result.match,
    });
  return results;
}
async function resolvePassages(
  context: OperationContext,
  files: Stored["files"],
  request: Extract<RetrievalRequest, { action: "resolve" }>,
) {
  const results: SemanticPassage[] = [];
  for (const ref of request.results) {
    const file = files.find((entry) => entry.path === ref.path && entry.revision === ref.revision);
    if (!file?.chunks.some((chunk) => chunk.line === ref.line && chunk.endLine === ref.endLine))
      throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
    results.push(await readPassage(context, ref, 0));
  }
  return results;
}
export async function retrieveProjectPassages(
  context: OperationContext,
  request: RetrievalRequest,
) {
  const files = await freshFiles(context);
  // Restricted reads filter this outgoing view without deleting the owner's vectors.
  const data = {
    ...context.previous,
    files,
    skipped: context.previous.skipped + context.previous.files.length - files.length,
  };
  const results =
    request.action === "search"
      ? await searchPassages(context, files, request)
      : await resolvePassages(context, files, request);
  for (const result of results) {
    if ((await currentRevision(context.access, result.path, context.signal)) !== result.revision)
      throw new SemanticSearchError("SEMANTIC_SEARCH_SOURCE_CHANGED");
  }
  const retrieval =
    request.action === "search" && request.mode
      ? {
          mode: request.mode,
          strategy: "function-aware-lines" as const,
          lexical: request.mode !== "semantic",
          semantic: request.mode !== "exact",
        }
      : undefined;
  return {
    data,
    results,
    code: files.length ? undefined : "SEMANTIC_SEARCH_REINDEX_REQUIRED",
    retrieval,
  };
}
