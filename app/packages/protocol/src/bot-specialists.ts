import { z } from "zod";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const definition = {
  name: z.string().trim().min(1).max(160),
  instructions: z.string().max(16000),
  minimumRole: z.enum(["owner", "developer"]),
  projectId: id.nullable(),
};
export const SharedBotSpecialistSchema = z.strictObject({
  id,
  ...definition,
  revision: revision.refine((value) => value > 0),
  shared: z.boolean(),
});
export type SharedBotSpecialist = z.infer<typeof SharedBotSpecialistSchema>;
export const BotSpecialistsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("read"), id }),
  z.strictObject({
    action: z.literal("publish"),
    id,
    requestId: id,
    expectedRevision: revision,
    ...definition,
  }),
  z.strictObject({ action: z.literal("unpublish"), id, requestId: id, expectedRevision: revision }),
]);
export type BotSpecialistsRequest = z.infer<typeof BotSpecialistsRequestSchema>;
export const BotSpecialistsResultSchema = z.strictObject({
  records: z.array(SharedBotSpecialistSchema).max(256),
  canManage: z.boolean(),
});
export type BotSpecialistsResult = z.infer<typeof BotSpecialistsResultSchema>;
export const BotSpecialistsErrorSchema = z.enum([
  "SONG_SPECIALISTS_DENIED",
  "SONG_SPECIALISTS_INVALID",
  "SONG_SPECIALISTS_CONFLICT",
  "SONG_SPECIALISTS_LIMIT",
  "SONG_SPECIALISTS_UNAVAILABLE",
]);
export const BotSpecialistsSessionRequestSchema = z.strictObject({
  type: z.literal("song.specialists.request"),
  requestId: z.string().min(1).max(200),
  request: BotSpecialistsRequestSchema,
});
export const BotSpecialistsSessionResponseSchema = z.strictObject({
  type: z.literal("song.specialists.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotSpecialistsResultSchema.nullable(),
    error: BotSpecialistsErrorSchema.nullable(),
  }),
});

/** Separate optional RPC: old clients never receive account definitions in the explicit-sharing catalog. */
export const BotAccountSpecialistsRequestSchema = z.strictObject({
  userId: z.string().uuid(),
  request: BotSpecialistsRequestSchema,
});
export const BotAccountSpecialistsResultSchema = BotSpecialistsResultSchema.extend({
  userId: z.string().uuid(),
});
export type BotAccountSpecialistsResult = z.infer<typeof BotAccountSpecialistsResultSchema>;
export const BotAccountSpecialistsSessionRequestSchema = z.strictObject({
  type: z.literal("song.account-specialists.request"),
  requestId: z.string().min(1).max(200),
  ...BotAccountSpecialistsRequestSchema.shape,
});
export const BotAccountSpecialistsSessionResponseSchema = z.strictObject({
  type: z.literal("song.account-specialists.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotAccountSpecialistsResultSchema.nullable(),
    error: BotSpecialistsErrorSchema.nullable(),
  }),
});
