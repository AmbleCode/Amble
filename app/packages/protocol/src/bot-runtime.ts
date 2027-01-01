import { z } from "zod";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Revision = z.number().int().safe().nonnegative();

export const BotRuntimeOperationKindSchema = z.enum([
  "turn",
  "call",
  "tool",
  "schedule",
  "computer",
  "learning",
]);
export type BotRuntimeOperationKind = z.infer<typeof BotRuntimeOperationKindSchema>;
export const BotRuntimeCleanupSchema = z.strictObject({
  id: Id,
  kind: BotRuntimeOperationKindSchema,
  outcome: z.enum(["stopping", "stopped", "not_current", "failed"]),
});
export type BotRuntimeCleanup = z.infer<typeof BotRuntimeCleanupSchema>;
export const BotRuntimeResultSchema = z.strictObject({
  paused: z.boolean(),
  revision: Revision,
  updatedAt: z.number().int().safe().nonnegative(),
  durability: z.enum(["confirmed", "unconfirmed"]),
  cleanup: z.array(BotRuntimeCleanupSchema).max(2048),
});
export type BotRuntimeResult = z.infer<typeof BotRuntimeResultSchema>;
/**
 * COMPAT(botPause): added in 0.2.10. The Owner pauses one Bot: its schedules, triggers and proactive
 * runs hold. Sent only to a host advertising `features.botPause`.
 */
export const BotPausesSchema = z.object({
  type: z.literal("bot_pauses"),
  paused: z.array(Id).max(2048),
  /**
   * When each timed pause ends, in epoch milliseconds. A host that sends this takes `until` on
   * `set_bot_paused`; without it a pause has no end time.
   */
  until: z.record(z.string(), z.number().int().positive()).optional(),
});
export type BotPauses = z.infer<typeof BotPausesSchema>;
export const BotPauseRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("pause_list") }),
  z.strictObject({
    action: z.literal("set_bot_paused"),
    dotId: Id,
    paused: z.boolean(),
    /** Sent only to a host whose replies carry `until`. */
    until: z.number().int().safe().positive().optional(),
  }),
]);
export type BotPauseRequest = z.infer<typeof BotPauseRequestSchema>;
export const isBotPauseRequest = (request: { action: string }): request is BotPauseRequest =>
  request?.action === "pause_list" || request?.action === "set_bot_paused";

/**
 * COMPAT(botNotifications): added in 0.2.10. How much one Bot may notify the Owner: everything, only
 * its questions and approvals, or nothing. Sent only to a host advertising `features.botNotifications`.
 */
export const BotNotifyLevelSchema = z.enum(["all", "needsInput", "none"]);
export type BotNotifyLevel = z.infer<typeof BotNotifyLevelSchema>;
export const BotNotifyLevelsSchema = z.object({
  type: z.literal("bot_notify_levels"),
  /** Bots not listed notify for everything. */
  levels: z.array(z.object({ dotId: Id, level: BotNotifyLevelSchema })).max(2048),
});
export type BotNotifyLevels = z.infer<typeof BotNotifyLevelsSchema>;
export const BotNotifyRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("notify_list") }),
  z.strictObject({
    action: z.literal("set_bot_notify_level"),
    dotId: Id,
    level: BotNotifyLevelSchema,
  }),
]);
export type BotNotifyRequest = z.infer<typeof BotNotifyRequestSchema>;
export const isBotNotifyRequest = (request: { action: string }): request is BotNotifyRequest =>
  request?.action === "notify_list" || request?.action === "set_bot_notify_level";

export const BotRuntimeRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("enroll_agent"), agentId: Id, dotId: Id }),
  z.strictObject({
    action: z.literal("set_paused"),
    paused: z.boolean(),
    expectedRevision: Revision,
    requestId: Id,
  }),
]);
export type BotRuntimeRequest = z.infer<typeof BotRuntimeRequestSchema>;
export const BotRuntimeCallRequestSchema = z.strictObject({
  type: z.literal("bot.runtime.request"),
  requestId: Id,
  request: z.union([BotRuntimeRequestSchema, BotPauseRequestSchema, BotNotifyRequestSchema]),
});
export const BotRuntimeCallResponseSchema = z.strictObject({
  type: z.literal("bot.runtime.response"),
  payload: z.strictObject({
    requestId: Id,
    result: z.union([BotRuntimeResultSchema, BotPausesSchema, BotNotifyLevelsSchema]).nullable(),
    error: z.string().max(160).nullable(),
  }),
});

/** Exact enable-attempt identity; a late event cannot end a replacement call. */
export const BotRuntimeCallEndedSchema = z.strictObject({
  type: z.literal("bot.runtime.call-ended"),
  payload: z.strictObject({
    agentId: Id,
    requestId: Id,
    reason: z.literal("paused"),
  }),
});
export type BotRuntimeCallEndedPayload = z.infer<typeof BotRuntimeCallEndedSchema>["payload"];
