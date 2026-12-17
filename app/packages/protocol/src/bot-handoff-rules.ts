import { z } from "zod";

const id = z.string().min(1).max(120);
/** The most Bots one "Only these" list may name. */
export const BOT_HANDOFF_RULE_MAX_BOTS = 256;

/**
 * COMPAT(botHandoffRules): which other Bots a Bot may hand work to on one computer. It only ever
 * narrows what the host already allows. `botIds` counts only for `only`. Added in v0.2.7.
 */
export const BotHandoffRuleSchema = z.object({
  mode: z.enum(["default", "none", "only"]),
  botIds: z.array(id).max(BOT_HANDOFF_RULE_MAX_BOTS),
});
export type BotHandoffRule = z.infer<typeof BotHandoffRuleSchema>;

export const DEFAULT_BOT_HANDOFF_RULE: BotHandoffRule = { mode: "default", botIds: [] };

export const BotHandoffRuleRequestSchema = z.object({
  action: z.literal("handoff_rule"),
  botId: id,
});
export const BotHandoffRuleSetRequestSchema = z.object({
  action: z.literal("set_handoff_rule"),
  botId: id,
  rule: BotHandoffRuleSchema,
});
export const BotHandoffRuleResultSchema = z.object({
  type: z.literal("handoff_rule"),
  botId: id,
  rule: BotHandoffRuleSchema,
});
