// File search RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

// New dotted-namespace file search RPC. The request carries the match options at
// the top level and the response returns correlated matches under `payload`.
export const FilesSearchRequestSchema = z.object({
  type: z.literal("files.search.request"),
  cwd: z.string(),
  query: z.string(),
  // Omitted mode reads as "files"; normalize after validation.
  mode: z.enum(["files", "text"]).optional(),
  matchCase: z.boolean().optional(),
  wholeWord: z.boolean().optional(),
  regex: z.boolean().optional(),
  scope: z.string().optional(),
  limit: z.number().int().positive().optional(),
  requestId: z.string(),
});

export const FilesSearchMatchSchema = z.object({
  path: z.string(),
  line: z.number().int().positive().optional(),
  column: z.number().int().positive().optional(),
  length: z.number().int().nonnegative().optional(),
  preview: z.string().optional(),
});

export const FilesSearchResponseSchema = z.object({
  type: z.literal("files.search.response"),
  payload: z.object({
    results: z.array(FilesSearchMatchSchema),
    scanned: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    truncated: z.boolean(),
    error: z.string().nullable(),
    requestId: z.string(),
  }),
});

export type FilesSearchRequest = z.infer<typeof FilesSearchRequestSchema>;
export type FilesSearchResponse = z.infer<typeof FilesSearchResponseSchema>;
export type FilesSearchMatch = z.infer<typeof FilesSearchMatchSchema>;
