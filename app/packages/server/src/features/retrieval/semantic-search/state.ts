import { z } from "zod";
import { SemanticSearchError, type SemanticSearchResponse } from "./contracts.js";

export const MAX_CHUNKS = 256;
export const MAX_FILES = 256;
export const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const Chunk = z
  .strictObject({
    line: z.number().int().min(1).max(65536),
    endLine: z.number().int().min(1).max(65536),
    vector: z.array(z.number().finite()).min(2).max(2048),
  })
  .refine((value) => value.endLine >= value.line && value.endLine - value.line < 40);
const StoredFile = z.strictObject({
  path: z.string().max(240),
  revision: z.string().min(1).max(256),
  chunks: z.array(Chunk).max(MAX_CHUNKS),
});
export const StoredIndex = z.strictObject({
  version: z.literal(1),
  endpoint: z.string().max(512),
  model: z.string().max(160),
  enabled: z.boolean(),
  files: z.array(StoredFile).max(MAX_FILES),
  skipped: z.number().int().min(0),
  limited: z.boolean(),
});
export type Stored = z.infer<typeof StoredIndex>;
export interface State {
  data: Stored;
  code?: string;
  controller?: AbortController;
  writes: Promise<void>;
  used: number;
  fence: number;
}
export const emptyData = (): Stored => ({
  version: 1,
  endpoint: "http://127.0.0.1:11434/v1/embeddings",
  model: "",
  enabled: false,
  files: [],
  skipped: 0,
  limited: false,
});
export function assertDimensions(files: Stored["files"]) {
  const dimension = files[0]?.chunks[0]?.vector.length;
  if (files.some((file) => file.chunks.some((chunk) => chunk.vector.length !== dimension)))
    throw new SemanticSearchError("SEMANTIC_SEARCH_MODEL_CHANGED");
}
function indexStatus(state: State): SemanticSearchResponse["status"] {
  if (state.controller) return "indexing";
  if (state.code) return "error";
  if (!state.data.enabled) return "disabled";
  if (!state.data.files.length) return "unavailable";
  if (state.data.limited || state.data.skipped) return "partial";
  return "ready";
}
export const response = (state: State): SemanticSearchResponse => ({
  status: indexStatus(state),
  enabled: state.data.enabled,
  endpoint: state.data.endpoint,
  model: state.data.model,
  indexedFiles: state.data.files.length,
  chunks: state.data.files.reduce((sum, file) => sum + file.chunks.length, 0),
  skipped: state.data.skipped,
  limited: state.data.limited,
  ...(state.code ? { code: state.code } : {}),
});
