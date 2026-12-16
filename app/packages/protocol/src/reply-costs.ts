import { z } from "zod";

/** One finished reply. A null field is one the provider did not report. */
export const ReplySchema = z.object({
  at: z.string(),
  agentId: z.string(),
  title: z.string().nullable(),
  provider: z.string(),
  model: z.string().nullable(),
  tokens: z.string().nullable(),
  cache: z.string().nullable(),
  cost: z.string().nullable(),
  costUsd: z.number().nonnegative().nullable(),
});

const ReplyCostsSummarySchema = z.object({
  replies: z.number(),
  /** How many of `replies` came with a cost. */
  priced: z.number(),
  /** Null when no reply came with a cost. */
  costUsd: z.number().nullable(),
  /** Newest first. */
  recent: z.array(ReplySchema),
});

export type Reply = z.infer<typeof ReplySchema>;
export type ReplyCostsSummary = z.infer<typeof ReplyCostsSummarySchema>;

export const ReplyCostsGetRequestMessageSchema = z.object({
  type: z.literal("daemon.get_reply_costs.request"),
  requestId: z.string(),
  /** ISO time the totals start at, normally local midnight on the client. */
  since: z.string(),
});

export const ReplyCostsGetResponseMessageSchema = z.object({
  type: z.literal("daemon.get_reply_costs.response"),
  payload: z.object({
    requestId: z.string(),
    summary: ReplyCostsSummarySchema.nullable(),
    error: z.string().nullable(),
  }),
});
