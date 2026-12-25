import { z } from "zod";
import { PromptTaskModeSchema } from "./task-mode.js";

/** Optional runtime metadata; older peers ignore it without losing ordinary agents. */
export const AGENT_GOAL_METADATA_KEY = "amble.agentGoal";

export const AgentGoalSchema = z.object({
  objective: z.string().min(1),
  status: z.enum(["active", "paused", "blocked", "usageLimited", "budgetLimited", "complete"]),
  taskMode: z.literal("multitask").optional(),
  tokenBudget: z.number().int().nonnegative().nullable().optional(),
  tokensUsed: z.number().int().nonnegative().optional(),
  timeUsedSeconds: z.number().int().nonnegative().optional(),
  createdAt: z.number().int().nonnegative().optional(),
  updatedAt: z.number().int().nonnegative().optional(),
});

export const AgentGoalSnapshotSchema = z.object({
  version: z.literal(1),
  threadId: z.string().min(1),
  /** Managed goals bind to the authenticated host agent, independently of native thread IDs. */
  engine: z.literal("managed").optional(),
  agentId: z.string().min(1).optional(),
  availability: z.enum(["ready", "unavailable"]),
  goal: AgentGoalSchema.nullable(),
  error: z.string().optional(),
  modeChangeSupported: z.boolean().optional(),
  /** Amble workflow configuration, separate from native objective/accounting. */
  workflowMode: PromptTaskModeSchema.optional(),
  /** A user turn must commit the new native collaboration mode before resume. */
  workflowNeedsUserTurn: z.boolean().optional(),
  /** Host observation identity, including native versions without timestamps. */
  workflowGoalId: z.string().min(1).max(128).optional(),
});

export const AgentGoalModeChangeSchema = z.object({
  threadId: z.string().min(1).max(128),
  objective: z
    .string()
    .min(1)
    .max(8000)
    .refine((value) => Array.from(value).length <= 4000),
  createdAt: z.number().int().nonnegative().optional(),
  goalId: z.string().min(1).max(128).optional(),
  expectedMode: PromptTaskModeSchema,
  mode: PromptTaskModeSchema,
});
/**
 * Edit a goal's objective in place. The goal's identity and the objective the editor read must
 * still match, so a concurrent change is refused instead of overwritten. It never starts a turn.
 */
export const AgentGoalEditSchema = z.object({
  threadId: z.string().min(1).max(128),
  goalId: z.string().min(1).max(128),
  expectedObjective: z.string().min(1).max(8000),
  objective: z
    .string()
    .min(1)
    .max(8000)
    .refine((value) => value.trim().length > 0 && Array.from(value.trim()).length <= 4000),
});
export type AgentGoalEdit = z.infer<typeof AgentGoalEditSchema>;

export type AgentGoalModeChange = z.infer<typeof AgentGoalModeChangeSchema>;

export type AgentGoal = z.infer<typeof AgentGoalSchema>;
export type AgentGoalSnapshot = z.infer<typeof AgentGoalSnapshotSchema>;

export function readAgentGoalSnapshot(
  runtimeInfo?: {
    sessionId: string | null;
    extra?: Record<string, unknown>;
  } | null,
  agentId?: string,
): AgentGoalSnapshot | undefined {
  const parsed = AgentGoalSnapshotSchema.safeParse(runtimeInfo?.extra?.[AGENT_GOAL_METADATA_KEY]);
  if (!parsed.success) return undefined;
  if (parsed.data.engine === "managed") {
    return agentId && parsed.data.agentId === agentId && parsed.data.threadId === agentId
      ? parsed.data
      : undefined;
  }
  return parsed.data.threadId === runtimeInfo?.sessionId ? parsed.data : undefined;
}
