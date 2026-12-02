import { z } from "zod";

const scope = {
  agentId: z.string().min(1).max(160),
  workspaceId: z.string().min(1).max(160),
  cwd: z.string().min(1).max(4096),
};
const passage = z.strictObject({
  path: z.string().min(1).max(512),
  revision: z.string().min(1).max(256),
  line: z.number().int().positive(),
  endLine: z.number().int().positive(),
});
const searchMode = z.enum(["hybrid", "semantic", "exact"]);
export const SemanticSearchInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("cancel") }),
  z.strictObject({ action: z.literal("disable") }),
  z.strictObject({ action: z.literal("index") }),
  z.strictObject({
    action: z.literal("configure"),
    endpoint: z.string().min(1).max(512),
    model: z.string().min(1).max(160),
  }),
  z.strictObject({
    action: z.literal("search"),
    query: z.string().min(1).max(2000),
    limit: z.number().int().min(1).max(30).optional(),
    mode: searchMode.optional(),
  }),
  z.strictObject({ action: z.literal("resolve"), results: z.array(passage).min(1).max(12) }),
]);
export type SemanticSearchInput = z.infer<typeof SemanticSearchInputSchema>;
export const SemanticSearchResultSchema = z.strictObject({
  status: z.enum(["disabled", "unavailable", "ready", "indexing", "partial", "error"]),
  enabled: z.boolean(),
  endpoint: z.string().max(512).optional(),
  model: z.string().max(160).optional(),
  indexedFiles: z.number().int().nonnegative(),
  chunks: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  limited: z.boolean(),
  retrieval: z
    .strictObject({
      mode: searchMode,
      strategy: z.literal("function-aware-lines"),
      lexical: z.boolean(),
      semantic: z.boolean(),
    })
    .optional(),
  code: z
    .string()
    .regex(/^SEMANTIC_SEARCH_[A-Z_]+$/)
    .optional(),
  results: z
    .array(
      passage.extend({
        text: z.string().max(16384),
        score: z.number().finite(),
        match: z.enum(["exact", "semantic", "hybrid"]).optional(),
      }),
    )
    .max(30)
    .optional(),
});
export type SemanticSearchResult = z.infer<typeof SemanticSearchResultSchema>;
export const SemanticSearchRequestSchema = z.strictObject({
  type: z.literal("workspace.semantic_search.request"),
  requestId: z.string().min(1).max(160),
  ...scope,
  input: SemanticSearchInputSchema,
});
export const SemanticSearchResponseSchema = z.strictObject({
  type: z.literal("workspace.semantic_search.response"),
  payload: z.strictObject({ requestId: z.string(), ...scope, result: SemanticSearchResultSchema }),
});
