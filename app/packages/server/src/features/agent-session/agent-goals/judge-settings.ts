import { z } from "zod";

export const GoalJudgeSettingsSchema = z
  .object({
    agentId: z.string().min(1).max(128),
    model: z.string().min(1).max(512),
    maxAttempts: z.number().int().min(1).max(5).default(2),
  })
  .strict();
export type GoalJudgeSettings = z.infer<typeof GoalJudgeSettingsSchema>;
