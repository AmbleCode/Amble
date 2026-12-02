import { z } from "zod";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Channel = z.string().regex(/^[CGD][A-Z0-9]{2,40}$/);

/** Text-only specialist context. Credentials, private pages and web chat IDs are excluded. */
export const SongSlackSpecialistSchema = z.strictObject({
  dotId: Id,
  name: z
    .string()
    .min(1)
    .max(160)
    .refine((value) => value.trim().length > 0),
  instructions: z.string().max(16000),
});
export const SongSlackBindingSchema = z.strictObject({
  connectionId: Id,
  channelId: Channel,
  specialist: SongSlackSpecialistSchema,
  revision: z.number().int().positive(),
  enabled: z.boolean(),
  updatedAt: z.number().int().nonnegative(),
});
export type SongSlackBinding = z.infer<typeof SongSlackBindingSchema>;

export const SongWorkflowsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list_slack") }),
  z.strictObject({
    action: z.literal("bind_slack"),
    connectionId: Id,
    channelId: Channel,
    specialist: SongSlackSpecialistSchema,
    expectedRevision: z.number().int().nonnegative(),
  }),
  z.strictObject({
    action: z.literal("pause_slack"),
    connectionId: Id,
    channelId: Channel,
    expectedRevision: z.number().int().positive(),
  }),
  z.strictObject({
    action: z.literal("recover_slack"),
    connectionId: Id,
    channelId: Channel,
    expectedRevision: z.number().int().nonnegative(),
  }),
  z.strictObject({
    action: z.literal("retire_slack"),
    connectionId: Id,
    channelId: Channel,
    expectedRevision: z.number().int().positive(),
  }),
]);
export type SongWorkflowsRequest = z.infer<typeof SongWorkflowsRequestSchema>;
export const SongWorkflowsResultSchema = z.strictObject({
  bindings: z.array(SongSlackBindingSchema).max(256),
  recovery: z
    .array(
      z.strictObject({
        connectionId: Id,
        channelId: Channel,
        revision: z.number().int().nonnegative(),
        reason: z.enum(["uncertain_change", "uncertain_creation"]),
      }),
    )
    .max(256)
    .optional(),
  capacity: z
    .strictObject({
      used: z.number().int().nonnegative(),
      reserved: z.number().int().nonnegative(),
      limit: z.literal(1024),
    })
    .optional(),
});
export type SongWorkflowsResult = z.infer<typeof SongWorkflowsResultSchema>;

export const SongWorkflowsCallRequestSchema = z.strictObject({
  type: z.literal("song.workflows.request"),
  requestId: Id,
  request: SongWorkflowsRequestSchema,
});
export const SongWorkflowsCallResponseSchema = z.strictObject({
  type: z.literal("song.workflows.response"),
  payload: z.strictObject({ requestId: Id, result: SongWorkflowsResultSchema }),
});
