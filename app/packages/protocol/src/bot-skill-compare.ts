import { z } from "zod";

// COMPAT(botSkillCompare): additive wire shapes for trying a skill change before approving it.
// Added in 0.2.10. Hosts advertise server_info.features.botSkillCompare; remove the gate after
// 2027-12-28 once the supported host floor has it.

export const SKILL_COMPARE_MAX_TASKS = 3;
export const SKILL_COMPARE_TASK_MAX = 4000;
const SKILL_MAX = 128 * 1024;

const Id = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Task = z.string().trim().min(1).max(SKILL_COMPARE_TASK_MAX);

export const BotSkillCompareRequestSchema = z.discriminatedUnion("action", [
  /** The two texts of a skill change an agent proposed, and who proposed it. */
  z.strictObject({ action: z.literal("proposal"), proposalId: Id }),
  /** The owner's recent requests to this agent, offered as test tasks. */
  z.strictObject({ action: z.literal("tasks"), agentId: Id }),
  /** Sizes a comparison without calling any model. */
  z.strictObject({
    action: z.literal("estimate"),
    agentId: Id,
    before: z.string().max(SKILL_MAX).nullable(),
    after: z.string().max(SKILL_MAX),
    tasks: z.array(Task).min(1).max(SKILL_COMPARE_MAX_TASKS),
  }),
  /** One tool-free reply to one task. `skill: null` answers without any skill. */
  z.strictObject({
    action: z.literal("answer"),
    agentId: Id,
    skill: z.string().max(SKILL_MAX).nullable(),
    task: Task,
  }),
]);
export type BotSkillCompareRequest = z.infer<typeof BotSkillCompareRequestSchema>;

export const BotSkillCompareResultSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("proposal"),
    agentId: z.string(),
    before: z.string().max(SKILL_MAX).nullable(),
    after: z.string().max(SKILL_MAX),
  }),
  z.object({
    type: z.literal("tasks"),
    tasks: z
      .array(z.object({ text: z.string().max(SKILL_COMPARE_TASK_MAX), at: z.number() }))
      .max(12),
  }),
  z.object({
    type: z.literal("estimate"),
    provider: z.string(),
    model: z.string(),
    calls: z.number().int().nonnegative(),
    /** Approximate: about four characters to a token. */
    inputTokens: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("answer"),
    text: z.string().max(64_000),
    /** Provider-reported; absent when the provider does not say. */
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
  }),
]);
export type BotSkillCompareResult = z.infer<typeof BotSkillCompareResultSchema>;

export const BotSkillCompareCallRequestSchema = z.strictObject({
  type: z.literal("bot.skill-compare.request"),
  requestId: Id,
  request: BotSkillCompareRequestSchema,
});

export const BotSkillCompareCallResponseSchema = z.strictObject({
  type: z.literal("bot.skill-compare.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotSkillCompareResultSchema.nullable(),
    /** `BOT_SKILL_COMPARE_DENIED | _INVALID | _MODEL | _UNAVAILABLE`. */
    error: z.string().max(160).nullable(),
  }),
});
