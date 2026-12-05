import { z } from "zod";

/** Request intent, independent of the provider's permission mode. */
export const PromptTaskModeSchema = z.enum([
  "agent",
  "plan",
  "debug",
  "multitask",
  "ask",
  "manager",
]);
export type PromptTaskMode = z.infer<typeof PromptTaskModeSchema>;
