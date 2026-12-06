import { LEGACY_BOT_AGENT_LABEL } from "./bots-compat-aliases.js";
import { z } from "zod";
import { BotKnowledgePolicySchema } from "./bot-knowledge.js";

const id = z.string().min(1).max(120);
/**
 * How often a new Bot chat runs on its own, as the Owner chose it (ADR-0360). The host creates
 * exactly this or fails the creation.
 */
export const BotRunScheduleSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("hourly") }),
  z.strictObject({
    type: z.literal("cron"),
    expression: z.string().min(1).max(120),
    timezone: z.string().min(1).max(120).optional(),
  }),
  z.strictObject({ type: z.literal("off") }),
]);
export type BotRunSchedule = z.infer<typeof BotRunScheduleSchema>;
/** Explicit initial-Send intent, validated by the receiving owner host before the first prompt. */
export const BotCreationIntentSchema = z
  .strictObject({
    draftId: id,
    dotId: id,
    spaceIds: z.array(id).max(64),
    defaultSpaceId: id.nullable(),
    pageMode: z.enum(["read", "write"]),
    /** Opt into native MCP mediation; this grants no connection/tool access by itself. */
    managedConnections: z.boolean().optional(),
    policy: BotKnowledgePolicySchema,
    // COMPAT(botChatCreation, ADR-0360): sent only to hosts that advertise the flag. Absent
    // (an older app) keeps the host's hourly default.
    runSchedule: BotRunScheduleSchema.optional(),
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
        message: "Link and authorize a Space before granting Bots capabilities",
      });
  });
export type BotCreationIntent = z.infer<typeof BotCreationIntentSchema>;

/** Discovery metadata only. Labels never establish host grants or runtime membership. */
// COMPAT(botsWireNames): agents created before the rename carry this label; see bots-compat-aliases.ts.
export const BOT_AGENT_DESCRIPTOR_LABEL = LEGACY_BOT_AGENT_LABEL;
export const BotAgentDescriptorSchema = z.strictObject({
  version: z.literal(1),
  dotId: id,
  name: z.string().trim().min(1).max(160),
  instructions: z.string().min(1).max(16000),
  createdAt: z.number().int().safe().nonnegative(),
});
export type BotAgentDescriptor = z.infer<typeof BotAgentDescriptorSchema>;

export function readBotAgentDescriptor(labels: Record<string, string> | undefined) {
  const raw = labels?.[BOT_AGENT_DESCRIPTOR_LABEL];
  if (!raw || raw.length > 100000) return null;
  try {
    const result = BotAgentDescriptorSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
