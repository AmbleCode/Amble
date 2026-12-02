import { z } from "zod";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import { ManagerPeerExecutionRefSchema } from "@getpaseo/protocol/manager-peer-execution-ref";
import { ManagerReviewError } from "./contracts.js";
import { managerReviewDigest } from "./inspection.js";

/** Model-visible terminal summaries contain no native identities, queues or provider error text. */
export const ManagerReviewExecutionContextSchema = z
  .object({
    execution: ManagerPeerExecutionRefSchema,
    steps: z
      .array(
        z
          .object({
            stepId: z.string().min(1).max(256),
            title: z.string().min(1).max(2000),
            status: z.enum(["completed", "failed"]),
            dependencyFailure: z.enum(["block", "continue"]),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type ManagerReviewExecutionContext = z.infer<typeof ManagerReviewExecutionContextSchema>;

export function requireManagerReviewExecutionContext(
  task: ManagerTask,
  value: ManagerReviewExecutionContext,
): ManagerReviewExecutionContext {
  const context = ManagerReviewExecutionContextSchema.parse(value);
  const approvedIds = task.proposal.steps.map((step) => step.id);
  const ids = context.steps.map((step) => step.stepId);
  if (
    (task.executionGeneration ?? 0) !== context.execution.generation ||
    ids.length !== approvedIds.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !approvedIds.includes(id))
  )
    throw new ManagerReviewError();
  // The native plan owner checks effective titles/dependencies/placements and truthful terminal states.
  return context;
}

export function managerReviewExecutionContextDigest(
  context: ManagerReviewExecutionContext,
): string {
  return managerReviewDigest(JSON.stringify(ManagerReviewExecutionContextSchema.parse(context)));
}
