import { z } from "zod";
import { SongKnowledgePolicySchema } from "./song-knowledge.js";

const id = z.string().min(1).max(120);
/**
 * How often a new Bot chat runs on its own, as the Owner chose it (ADR-0360). The host creates
 * exactly this or fails the creation.
 */
export const SongRunScheduleSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("hourly") }),
  z.strictObject({
    type: z.literal("cron"),
    expression: z.string().min(1).max(120),
    timezone: z.string().min(1).max(120).optional(),
  }),
  z.strictObject({ type: z.literal("off") }),
]);
export type SongRunSchedule = z.infer<typeof SongRunScheduleSchema>;
/** Explicit initial-Send intent, validated by the receiving owner host before the first prompt. */
export const SongCreationIntentSchema = z
  .strictObject({
    draftId: id,
    dotId: id,
    spaceIds: z.array(id).max(64),
    defaultSpaceId: id.nullable(),
    pageMode: z.enum(["read", "write"]),
    /** Opt into native MCP mediation; this grants no connection/tool access by itself. */
    managedConnections: z.boolean().optional(),
    policy: SongKnowledgePolicySchema,
    // COMPAT(songChatCreation, ADR-0360): sent only to hosts that advertise the flag. Absent
    // (an older app) keeps the host's hourly default.
    runSchedule: SongRunScheduleSchema.optional(),
  })
  .superRefine((intent, context) => {
    if (new Set(intent.spaceIds).size !== intent.spaceIds.length)
      context.addIssue({ code: "custom", path: ["spaceIds"], message: "Spaces must be unique" });
    if (intent.defaultSpaceId && !intent.spaceIds.includes(intent.defaultSpaceId))
      context.addIssue({
        code: "custom",
        path: ["defaultSpaceId"],
        message: "The default must be an authorized Space",
      });
    if (!intent.spaceIds.length && Object.values(intent.policy).some(Boolean))
      context.addIssue({
        code: "custom",
        path: ["policy"],
        message: "Link and authorize a Space before granting Song capabilities",
      });
  });
export type SongCreationIntent = z.infer<typeof SongCreationIntentSchema>;

/** Discovery metadata only. Labels never establish host grants or runtime membership. */
export const SONG_AGENT_DESCRIPTOR_LABEL = "lyre.song.agent.v1";
/** Workspace metadata key naming the Bot that owns a host-provisioned Bots workspace. */
export const BOT_WORKSPACE_DOT_ID_KEY = "lyre.song.botDotId";
export const SongAgentDescriptorSchema = z.strictObject({
  version: z.literal(1),
  dotId: id,
  name: z.string().trim().min(1).max(160),
  instructions: z.string().min(1).max(16000),
  createdAt: z.number().int().safe().nonnegative(),
});
export type SongAgentDescriptor = z.infer<typeof SongAgentDescriptorSchema>;

export function readSongAgentDescriptor(labels: Record<string, string> | undefined) {
  const raw = labels?.[SONG_AGENT_DESCRIPTOR_LABEL];
  if (!raw || raw.length > 100000) return null;
  try {
    const result = SongAgentDescriptorSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
