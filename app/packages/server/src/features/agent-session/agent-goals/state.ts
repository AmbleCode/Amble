import { AGENT_GOAL_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AgentGoalSchema,
  type AgentGoalModeChange,
  type AgentGoalSnapshot,
} from "@getpaseo/protocol/agent-goal";
import { PromptTaskModeSchema, type PromptTaskMode } from "@getpaseo/protocol/task-mode";

import { GoalJudgeSettingsSchema } from "./judge-settings.js";

export const ManagedGoalSchema = z.object({
  id: z.string().min(1).max(128),
  goal: AgentGoalSchema.extend({
    objective: z
      .string()
      .min(1)
      .max(8000)
      .refine((text) => Array.from(text).length <= 4000),
  }),
  workflowMode: PromptTaskModeSchema,
  workflowNeedsUserTurn: z.boolean().default(false),
  revision: z.number().int().nonnegative().default(0),
  evidence: z.string().max(8000).optional(),
  independentJudge: GoalJudgeSettingsSchema.optional(),
  judgeAttempts: z.number().int().nonnegative().default(0),
  judgeFeedback: z.string().max(4000).optional(),
  error: z.string().max(128).optional(),
});
export type ManagedGoal = z.infer<typeof ManagedGoalSchema>;

export function createManagedGoal(objective: string, workflowMode: PromptTaskMode): ManagedGoal {
  const text = objective.trim();
  if (!text || Array.from(text).length > 4000)
    throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.INVALID_OBJECTIVE);
  const now = Date.now();
  return {
    id: randomUUID(),
    goal: {
      objective: text,
      status: workflowMode === "plan" ? "paused" : "active",
      tokenBudget: null,
      createdAt: now,
      updatedAt: now,
    },
    workflowMode,
    workflowNeedsUserTurn: workflowMode === "plan",
    revision: 0,
    judgeAttempts: 0,
  };
}

export function managedGoalSnapshot(agentId: string, state?: ManagedGoal): AgentGoalSnapshot {
  return {
    version: 1,
    engine: "managed",
    agentId,
    threadId: agentId,
    availability: "ready",
    goal: state
      ? { ...state.goal, taskMode: state.workflowMode === "multitask" ? "multitask" : undefined }
      : null,
    modeChangeSupported: true,
    ...(state?.error ? { error: state.error } : {}),
    ...(state
      ? {
          workflowMode: state.workflowMode,
          workflowNeedsUserTurn: state.workflowNeedsUserTurn,
          workflowGoalId: state.id,
        }
      : {}),
  };
}

export function changeManagedGoalStatus(
  state: ManagedGoal,
  status: ManagedGoal["goal"]["status"],
): ManagedGoal {
  if (state.goal.status === "complete" && status !== "complete")
    throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.ALREADY_COMPLETE);
  if (status === "active") {
    if (state.workflowMode === "plan" || state.workflowNeedsUserTurn)
      throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.NEXT_REQUEST_REQUIRED);
  }
  return {
    ...state,
    ...(status === "active" ? { error: undefined, evidence: undefined } : {}),
    goal: { ...state.goal, status, updatedAt: Date.now() },
    revision: state.revision + 1,
  };
}

export function changeManagedGoalMode(
  agentId: string,
  state: ManagedGoal,
  change: AgentGoalModeChange,
): ManagedGoal {
  if (state.goal.status === "complete")
    throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.ALREADY_COMPLETE);
  if (
    change.threadId !== agentId ||
    change.goalId !== state.id ||
    change.objective !== state.goal.objective ||
    change.createdAt !== state.goal.createdAt ||
    change.expectedMode !== state.workflowMode
  )
    throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
  if (change.mode === state.workflowMode) return state;
  const planBoundary = change.mode === "plan" || state.workflowMode === "plan";
  const updated = changeManagedGoalStatus(state, planBoundary ? "paused" : state.goal.status);
  return {
    ...updated,
    workflowMode: change.mode,
    workflowNeedsUserTurn: planBoundary || state.workflowNeedsUserTurn,
  };
}

export function reportManagedGoal(
  state: ManagedGoal,
  input: { goalId: string; status: "complete" | "blocked"; evidence: string },
): ManagedGoal {
  if (state.id !== input.goalId || state.goal.status !== "active")
    throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
  const evidence = input.evidence.trim();
  if (!evidence || evidence.length > 8000)
    throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.EVIDENCE_REQUIRED);
  return { ...changeManagedGoalStatus(state, input.status), evidence };
}

export function restoreManagedGoal(input: unknown): ManagedGoal | undefined {
  const parsed = ManagedGoalSchema.safeParse(input);
  if (!parsed.success) return undefined;
  // Restoring durable intent is not fresh authority for autonomous work.
  return parsed.data.goal.status === "active"
    ? changeManagedGoalStatus(parsed.data, "paused")
    : parsed.data;
}
