import { z } from "zod";

/**
 * Search of the chat messages a computer has saved. Hosts advertise it with
 * `server_info.features.transcriptSearch`; clients never send these to older hosts.
 */
export const TranscriptSearchRequestMessageSchema = z.object({
  type: z.literal("history.transcripts.search.request"),
  requestId: z.string(),
  query: z.string().max(256),
  // `words`: every word, matching word beginnings, anywhere in the chat.
  // `exact`: the text as typed, case included. `regex`: a JavaScript pattern.
  mode: z.enum(["words", "exact", "regex"]),
  matchCase: z.boolean().optional(),
  sort: z.enum(["relevance", "recent"]).optional(),
  filter: z
    .object({
      projectId: z.string().optional(),
      provider: z.string().optional(),
      /** ISO times that bound the matching message. */
      since: z.string().optional(),
      until: z.string().optional(),
      status: z.enum(["all", "open", "archived"]).optional(),
      includeSubagents: z.boolean().optional(),
    })
    .optional(),
  limit: z.number().int().positive().max(100).optional(),
});

export const TranscriptSearchMatchSchema = z.object({
  seq: z.number().int().nonnegative(),
  role: z.enum(["user", "assistant"]),
  timestamp: z.string(),
  snippet: z.string(),
  /** `[start, end)` offsets into `snippet`. */
  highlights: z.array(z.tuple([z.number().int(), z.number().int()])),
  /** The neighbouring messages, shortened. */
  before: z.string().optional(),
  after: z.string().optional(),
});

export const TranscriptSearchResultSchema = z.object({
  agentId: z.string(),
  subagentId: z.string().optional(),
  subagentName: z.string().optional(),
  title: z.string().nullable(),
  provider: z.string(),
  workspaceId: z.string().nullable(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  archivedAt: z.string().nullable(),
  updatedAt: z.string(),
  matchCount: z.number().int().nonnegative(),
  matches: z.array(TranscriptSearchMatchSchema),
});

export const TranscriptSearchResponseMessageSchema = z.object({
  type: z.literal("history.transcripts.search.response"),
  payload: z.object({
    requestId: z.string(),
    results: z.array(TranscriptSearchResultSchema),
    coverage: z.object({
      /** Chats the caller may see that pass the chat filters. */
      chats: z.number().int().nonnegative(),
      /** Of those, chats whose messages are indexed and were searched. */
      searched: z.number().int().nonnegative(),
      /** Still being indexed; asking again searches more of them. */
      pending: z.number().int().nonnegative(),
      /** This computer has no saved messages for them. */
      withoutMessages: z.number().int().nonnegative(),
      /** More matched than was returned, or the search ran out of time. */
      truncated: z.boolean(),
    }),
    /** What the caller can filter by on this computer. */
    projects: z.array(z.object({ projectId: z.string(), name: z.string() })),
    providers: z.array(z.string()),
    error: z.enum(["invalid_pattern", "pattern_too_slow", "unavailable"]).nullable(),
  }),
});

export type TranscriptSearchRequest = z.infer<typeof TranscriptSearchRequestMessageSchema>;
export type TranscriptSearchMatch = z.infer<typeof TranscriptSearchMatchSchema>;
export type TranscriptSearchResult = z.infer<typeof TranscriptSearchResultSchema>;
export type TranscriptSearchPayload = z.infer<
  typeof TranscriptSearchResponseMessageSchema
>["payload"];
