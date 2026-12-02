import { z } from "zod";
import { SongKnowledgePolicySchema } from "./song-knowledge.js";
import { SongSlackBindingSchema, SongSlackSpecialistSchema } from "./song-workflows.js";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const SpaceId = z.string().min(1).max(120);
const Channel = z.string().regex(/^[CGD][A-Z0-9]{2,40}$/);

/** Owner-reviewed access for future private Slack threads; no web conversation identity. */
export const SongSlackToolGrantSchema = z
  .strictObject({
    model: z.string().trim().min(1).max(1000),
    spaceIds: z.array(SpaceId).min(1).max(64),
    defaultSpaceId: SpaceId.nullable(),
    pageMode: z.enum(["read", "write"]),
    policy: SongKnowledgePolicySchema,
    connectedApps: z.boolean(),
  })
  .superRefine((grant, context) => {
    if (new Set(grant.spaceIds).size !== grant.spaceIds.length)
      context.addIssue({ code: "custom", path: ["spaceIds"], message: "Spaces must be unique" });
    if (grant.defaultSpaceId && !grant.spaceIds.includes(grant.defaultSpaceId))
      context.addIssue({
        code: "custom",
        path: ["defaultSpaceId"],
        message: "Choose an authorized Space",
      });
  });
export type SongSlackToolGrant = z.infer<typeof SongSlackToolGrantSchema>;

export const SongSlackToolsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("inspect"), connectionId: Id, channelId: Channel }),
  z.strictObject({
    action: z.literal("bind"),
    connectionId: Id,
    channelId: Channel,
    specialist: SongSlackSpecialistSchema.refine((value) => value.dotId.length <= 120),
    grant: SongSlackToolGrantSchema.nullable(),
    expectedRevision: z.number().int().safe().nonnegative(),
  }),
]);
export type SongSlackToolsRequest = z.infer<typeof SongSlackToolsRequestSchema>;

export const SongSlackToolsResultSchema = z.strictObject({
  binding: SongSlackBindingSchema.nullable(),
  grant: SongSlackToolGrantSchema.nullable(),
  models: z
    .array(z.strictObject({ id: z.string().min(1).max(1000), label: z.string().min(1).max(160) }))
    .max(256),
  available: z.boolean(),
  errorCode: z
    .string()
    .regex(/^SONG_SLACK_TOOLS_[A-Z_]+$/)
    .nullable(),
});
export type SongSlackToolsResult = z.infer<typeof SongSlackToolsResultSchema>;

export const SongSlackToolsCallRequestSchema = z.strictObject({
  type: z.literal("song.slack-tools.request"),
  requestId: Id,
  request: SongSlackToolsRequestSchema,
});
export const SongSlackToolsCallResponseSchema = z.strictObject({
  type: z.literal("song.slack-tools.response"),
  payload: z.strictObject({
    requestId: Id,
    result: SongSlackToolsResultSchema.nullable(),
    error: z.string().nullable(),
  }),
});
