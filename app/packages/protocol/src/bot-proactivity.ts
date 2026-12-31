import { z } from "zod";

// Owner setting RPC for proactive Bot work: what the person wants to hear about, how, and when Bots
// look on their own. Hosts advertise server_info.features.botProactivity only while it is mounted.

const Items = z.array(z.string().trim().min(1).max(240)).max(20);
export const BotProactivityLookSlotSchema = z.enum(["morning", "afternoon", "evening"]);
/** The same presets as the Bot run-frequency picker. */
export const BotProactivityLookEverySchema = z.enum(["15m", "30m", "hourly", "daily"]);

export const BotProactivitySettingsSchema = z.object({
  enabled: z.boolean(),
  wantsToHear: Items,
  doNotWantToHear: Items,
  style: z.string().trim().max(400),
  lookTimes: z.array(BotProactivityLookSlotSchema).max(3),
  /** A repeating schedule instead of times of day. When set, `lookTimes` is ignored. */
  lookEvery: BotProactivityLookEverySchema.nullable().default(null),
  allowedWithoutAsking: Items,
  /** Don't wake a Bot for a repeating look when nothing has happened. Absent on older hosts. */
  skipQuietLooks: z.boolean().optional(),
});
export type BotProactivitySettings = z.infer<typeof BotProactivitySettingsSchema>;

export const BotProactivityRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("get") }),
  z.object({
    action: z.literal("set"),
    settings: BotProactivitySettingsSchema.partial(),
  }),
  /** "Don't bring this up again": holds one chat's matter back for a while. */
  z.object({
    action: z.literal("mute"),
    agentId: z.string().min(1).max(120),
    nudgeId: z.string().min(1).max(120),
  }),
]);
export type BotProactivityRequest = z.infer<typeof BotProactivityRequestSchema>;

const Id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const BotProactivityCallRequestSchema = z.object({
  type: z.literal("bot.proactivity.request"),
  requestId: Id,
  request: BotProactivityRequestSchema,
});

export const BotProactivityCallResponseSchema = z.object({
  type: z.literal("bot.proactivity.response"),
  payload: z.object({
    requestId: Id,
    result: BotProactivitySettingsSchema.nullable(),
    /** `BOT_PROACTIVITY_DENIED | _INVALID | _UNAVAILABLE`. */
    error: z.string().max(160).nullable(),
  }),
});
