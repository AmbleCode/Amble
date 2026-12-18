import { z } from "zod";

/** How many daily totals the host keeps for each Bot. */
export const BOT_COST_HISTORY_RETENTION_DAYS = 90;
export const BOT_COST_HISTORY_DEFAULT_DAYS = 30;

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const BotId = z.string().min(1).max(120);

/** One Bot's provider-reported reply cost on one local calendar day. */
export const BotCostDaySchema = z.object({
  date: DateKey,
  /** Finished replies recorded that day. */
  replies: z.number().int().nonnegative(),
  /** Replies whose provider reported a cost. */
  priced: z.number().int().nonnegative(),
  /** Sum of reported costs; null when no reply that day had a reported cost. */
  costUsd: z.number().nonnegative().nullable(),
});

export const BotCostHistorySchema = z.object({
  botId: BotId,
  /** Oldest first. Only days with at least one reply are included. */
  days: z.array(BotCostDaySchema).max(BOT_COST_HISTORY_RETENTION_DAYS),
});

export const BotCostHistoryRequestSchema = z.object({
  action: z.literal("get"),
  botId: BotId,
  days: z.number().int().min(1).max(BOT_COST_HISTORY_RETENTION_DAYS).optional(),
  /** The client's local date key, so week boundaries follow the person's day. */
  today: DateKey.optional(),
});

export const BotCostHistoryErrorSchema = z.enum([
  "BOT_COST_HISTORY_DENIED",
  "BOT_COST_HISTORY_INVALID",
  "BOT_COST_HISTORY_UNAVAILABLE",
]);

export const BotCostHistorySessionRequestSchema = z.object({
  type: z.literal("bot.cost-history.request"),
  requestId: z.string().min(1).max(200),
  request: BotCostHistoryRequestSchema,
});

export const BotCostHistorySessionResponseSchema = z.object({
  type: z.literal("bot.cost-history.response"),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    result: BotCostHistorySchema.nullable(),
    error: BotCostHistoryErrorSchema.nullable(),
  }),
});

export type BotCostDay = z.infer<typeof BotCostDaySchema>;
export type BotCostHistory = z.infer<typeof BotCostHistorySchema>;
export type BotCostHistoryRequest = z.infer<typeof BotCostHistoryRequestSchema>;
export type BotCostHistoryError = z.infer<typeof BotCostHistoryErrorSchema>;
