import { z } from "zod";
export const TaskBudgetLimitsSchema = z
  .object({
    runningSeconds: z.number().int().min(1).max(86400).nullable(),
    reportedCostUsd: z.number().finite().positive().max(100000).nullable(),
  })
  .strict();
export type TaskBudgetLimits = z.infer<typeof TaskBudgetLimitsSchema>;
export const TaskBudgetSnapshotSchema = z.object({
  limits: TaskBudgetLimitsSchema,
  runId: z.string().nullable(),
  startedAt: z.string().nullable(),
  reportedAt: z.string().nullable(),
  endedAt: z.string().nullable().optional(),
  accounting: z.enum(["managed_request_deltas", "native_unknown"]),
  reportedCostUsd: z.number().nonnegative().nullable(),
  inputTokens: z.number().nonnegative().nullable(),
  outputTokens: z.number().nonnegative().nullable(),
  missingCoverage: z.boolean(),
  costStopSupported: z.boolean(),
  stop: z.enum(["off", "armed", "requested", "execution_stopped", "refused"]),
  reason: z.enum(["running_time", "reported_cost"]).nullable(),
});
export type TaskBudgetSnapshot = z.infer<typeof TaskBudgetSnapshotSchema>;
export const TaskBudgetGetRequestSchema = z.object({
  type: z.literal("agent.task_budget.get.request"),
  requestId: z.string(),
  agentId: z.string().min(1).max(256),
});
export const TaskBudgetSetRequestSchema = z.object({
  type: z.literal("agent.task_budget.set.request"),
  requestId: z.string(),
  agentId: z.string().min(1).max(256),
  limits: TaskBudgetLimitsSchema,
});
export const TaskBudgetGetResponseSchema = z.object({
  type: z.literal("agent.task_budget.get.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    snapshot: TaskBudgetSnapshotSchema,
  }),
});
export const TaskBudgetSetResponseSchema = z.object({
  type: z.literal("agent.task_budget.set.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    snapshot: TaskBudgetSnapshotSchema,
  }),
});
