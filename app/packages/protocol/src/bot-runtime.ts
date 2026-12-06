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
  type: z.literal("song.runtime.request"),
  requestId: Id,
  request: BotRuntimeRequestSchema,
});
export const BotRuntimeCallResponseSchema = z.strictObject({
  type: z.literal("song.runtime.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotRuntimeResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});

/** Exact enable-attempt identity; a late event cannot end a replacement call. */
export const BotRuntimeCallEndedSchema = z.strictObject({
  type: z.literal("song.runtime.call-ended"),
  payload: z.strictObject({
    agentId: Id,
    requestId: Id,
    reason: z.literal("paused"),
  }),
});
export type BotRuntimeCallEndedPayload = z.infer<typeof BotRuntimeCallEndedSchema>["payload"];
