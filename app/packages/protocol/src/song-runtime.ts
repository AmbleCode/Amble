import { z } from "zod";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Revision = z.number().int().safe().nonnegative();

export const SongRuntimeOperationKindSchema = z.enum([
  "turn",
  "call",
  "tool",
  "schedule",
  "computer",
  "learning",
]);
export type SongRuntimeOperationKind = z.infer<typeof SongRuntimeOperationKindSchema>;
export const SongRuntimeCleanupSchema = z.strictObject({
  id: Id,
  kind: SongRuntimeOperationKindSchema,
  outcome: z.enum(["stopping", "stopped", "not_current", "failed"]),
});
export type SongRuntimeCleanup = z.infer<typeof SongRuntimeCleanupSchema>;
export const SongRuntimeResultSchema = z.strictObject({
  paused: z.boolean(),
  revision: Revision,
  updatedAt: z.number().int().safe().nonnegative(),
  durability: z.enum(["confirmed", "unconfirmed"]),
  cleanup: z.array(SongRuntimeCleanupSchema).max(2048),
});
export type SongRuntimeResult = z.infer<typeof SongRuntimeResultSchema>;
export const SongRuntimeRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("enroll_agent"), agentId: Id, dotId: Id }),
  z.strictObject({
    action: z.literal("set_paused"),
    paused: z.boolean(),
    expectedRevision: Revision,
    requestId: Id,
  }),
]);
export type SongRuntimeRequest = z.infer<typeof SongRuntimeRequestSchema>;
export const SongRuntimeCallRequestSchema = z.strictObject({
  type: z.literal("song.runtime.request"),
  requestId: Id,
  request: SongRuntimeRequestSchema,
});
export const SongRuntimeCallResponseSchema = z.strictObject({
  type: z.literal("song.runtime.response"),
  payload: z.strictObject({
    requestId: Id,
    result: SongRuntimeResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});

/** Exact enable-attempt identity; a late event cannot end a replacement call. */
export const SongRuntimeCallEndedSchema = z.strictObject({
  type: z.literal("song.runtime.call-ended"),
  payload: z.strictObject({
    agentId: Id,
    requestId: Id,
    reason: z.literal("paused"),
  }),
});
export type SongRuntimeCallEndedPayload = z.infer<typeof SongRuntimeCallEndedSchema>["payload"];
