import { z } from "zod";

// Owner setting RPC for proactive Bot work: what the person wants to hear about, how, and when Bots
// look on their own. Hosts advertise server_info.features.botProactivity only while it is mounted.

const Items = z.array(z.string().trim().min(1).max(240)).max(20);
export const BotProactivityLookSlotSchema = z.enum(["morning", "afternoon", "evening"]);

export const BotProactivitySettingsSchema = z.strictObject({
  enabled: z.boolean(),
  wantsToHear: Items,
  doNotWantToHear: Items,
  style: z.string().trim().max(400),
  lookTimes: z.array(BotProactivityLookSlotSchema).max(3),
  allowedWithoutAsking: Items,
});
export type BotProactivitySettings = z.infer<typeof BotProactivitySettingsSchema>;

export const BotProactivityRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get") }),
  z.strictObject({
    action: z.literal("set"),
    settings: BotProactivitySettingsSchema.partial(),
  }),
]);
export type BotProactivityRequest = z.infer<typeof BotProactivityRequestSchema>;

const Id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const BotProactivityCallRequestSchema = z.strictObject({
  type: z.literal("bot.proactivity.request"),
  requestId: Id,
  request: BotProactivityRequestSchema,
});

export const BotProactivityCallResponseSchema = z.strictObject({
  type: z.literal("bot.proactivity.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotProactivitySettingsSchema.nullable(),
    /** `BOT_PROACTIVITY_DENIED | _INVALID | _UNAVAILABLE`. */
    error: z.string().max(160).nullable(),
  }),
});
