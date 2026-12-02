import { z } from "zod";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const definition = {
  name: z.string().trim().min(1).max(160),
  instructions: z.string().max(16000),
  minimumRole: z.enum(["owner", "developer"]),
  projectId: id.nullable(),
};
export const SharedSongSpecialistSchema = z.strictObject({
  id,
  ...definition,
  revision: revision.refine((value) => value > 0),
  shared: z.boolean(),
});
export type SharedSongSpecialist = z.infer<typeof SharedSongSpecialistSchema>;
export const SongSpecialistsRequestSchema = z.discriminatedUnion("action", [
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
export type SongSpecialistsRequest = z.infer<typeof SongSpecialistsRequestSchema>;
export const SongSpecialistsResultSchema = z.strictObject({
  records: z.array(SharedSongSpecialistSchema).max(256),
  canManage: z.boolean(),
});
export type SongSpecialistsResult = z.infer<typeof SongSpecialistsResultSchema>;
export const SongSpecialistsErrorSchema = z.enum([
  "SONG_SPECIALISTS_DENIED",
  "SONG_SPECIALISTS_INVALID",
  "SONG_SPECIALISTS_CONFLICT",
  "SONG_SPECIALISTS_LIMIT",
  "SONG_SPECIALISTS_UNAVAILABLE",
]);
export const SongSpecialistsSessionRequestSchema = z.strictObject({
  type: z.literal("song.specialists.request"),
  requestId: z.string().min(1).max(200),
  request: SongSpecialistsRequestSchema,
});
export const SongSpecialistsSessionResponseSchema = z.strictObject({
  type: z.literal("song.specialists.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongSpecialistsResultSchema.nullable(),
    error: SongSpecialistsErrorSchema.nullable(),
  }),
});

/** Separate optional RPC: old clients never receive account definitions in the explicit-sharing catalog. */
export const SongAccountSpecialistsRequestSchema = z.strictObject({
  userId: z.string().uuid(),
  request: SongSpecialistsRequestSchema,
});
export const SongAccountSpecialistsResultSchema = SongSpecialistsResultSchema.extend({
  userId: z.string().uuid(),
});
export type SongAccountSpecialistsResult = z.infer<typeof SongAccountSpecialistsResultSchema>;
export const SongAccountSpecialistsSessionRequestSchema = z.strictObject({
  type: z.literal("song.account-specialists.request"),
  requestId: z.string().min(1).max(200),
  ...SongAccountSpecialistsRequestSchema.shape,
});
export const SongAccountSpecialistsSessionResponseSchema = z.strictObject({
  type: z.literal("song.account-specialists.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongAccountSpecialistsResultSchema.nullable(),
    error: SongSpecialistsErrorSchema.nullable(),
  }),
});
