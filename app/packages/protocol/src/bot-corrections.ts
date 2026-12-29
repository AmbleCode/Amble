import { z } from "zod";

// COMPAT(botCorrections): additive wire shapes for rules suggested from the owner's corrections.
// Added in 0.2.10. Hosts advertise server_info.features.botCorrections; remove the gate after
// 2027-12-28 once the supported host floor has it.

export const BOT_CORRECTION_RULE_MAX = 300;

const Id = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const BotCorrectionRuleSchema = z.object({
  id: Id,
  dotId: z.string().min(1).max(200),
  rule: z.string().min(1).max(BOT_CORRECTION_RULE_MAX),
  /** The owner's own words, exactly as sent (shortened when long). */
  evidence: z.array(z.object({ quote: z.string().max(400), at: z.number() })).max(4),
  /** Bumps whenever the text or evidence changes, so a decision names what was read. */
  revision: z.number().int().nonnegative(),
  createdAt: z.number(),
});
export type BotCorrectionRule = z.infer<typeof BotCorrectionRuleSchema>;

export const BotCorrectionsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get"), dotId: z.string().min(1).max(200) }),
  z.strictObject({
    action: z.literal("set"),
    dotId: z.string().min(1).max(200),
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("approve"),
    id: Id,
    expectedRevision: z.number().int().nonnegative(),
    /** The owner's edited wording; absent approves the suggestion as shown. */
    rule: z.string().trim().min(1).max(BOT_CORRECTION_RULE_MAX).optional(),
  }),
  z.strictObject({ action: z.literal("dismiss"), id: Id }),
  z.strictObject({ action: z.literal("remove"), id: Id }),
]);
export type BotCorrectionsRequest = z.infer<typeof BotCorrectionsRequestSchema>;

export const BotCorrectionsResultSchema = z.object({
  /** Default false. Nothing reads the owner's messages until this is on. */
  enabled: z.boolean(),
  /** Why the last check could not run; null when nothing is wrong. */
  problem: z.enum(["model", "failed"]).nullable(),
  suggestions: z.array(BotCorrectionRuleSchema).max(64),
  rules: z.array(BotCorrectionRuleSchema).max(64),
});
export type BotCorrectionsResult = z.infer<typeof BotCorrectionsResultSchema>;

export const BotCorrectionsCallRequestSchema = z.strictObject({
  type: z.literal("bot.corrections.request"),
  requestId: Id,
  request: BotCorrectionsRequestSchema,
});

export const BotCorrectionsCallResponseSchema = z.strictObject({
  type: z.literal("bot.corrections.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotCorrectionsResultSchema.nullable(),
    /** `BOT_CORRECTIONS_DENIED | _INVALID | _CHANGED | _LIMIT | _UNAVAILABLE`. */
    error: z.string().max(160).nullable(),
  }),
});
