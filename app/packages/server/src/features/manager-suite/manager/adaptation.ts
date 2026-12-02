import { z } from "zod";
import {
  ManagerProposalStepSchema,
  type ManagerTask,
  type ManagerProposal,
} from "@getpaseo/protocol/manager";
import type { ManagerAuthority } from "./service.js";
import type { ManagerAdaptationAdmission } from "./adaptation-admission.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { managerGraphGroups } from "./graph.js";
import type { ManagerExecutionPlan } from "./execution-plan/index.js";
export { ManagerExecutionPlanSchema, type ManagerExecutionPlan } from "./execution-plan/index.js";

export const ManagerAdaptationInputSchema = z
  .object({
    taskId: z.string().min(1).max(256),
    expectedRevision: z.number().int().nonnegative(),
    expectedGeneration: z.number().int().nonnegative(),
    reason: z.string().min(1).max(8000),
    steps: z.array(ManagerProposalStepSchema).min(1).max(100),
  })
  .strict();
export type ManagerAdaptationInput = z.infer<typeof ManagerAdaptationInputSchema>;
export interface ManagerAdaptationPorts {
  /** Actual current role/resource/placement and semantic scope admission, not model assertions. */
  validate(
    input: {
      task: ManagerTask;
      plan: ManagerExecutionPlan;
      admission?: ManagerAdaptationAdmission;
    },
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void; assertAppliedCurrent(): void }>;
}

/** Approval is unchanged. This admits only execution edits inside its exact producer envelope. */
export function assertManagerAdaptation(
  proposal: ManagerProposal,
  plan: ManagerExecutionPlan,
): void {
  if (
    plan.proposalRevision !== proposal.revision ||
    plan.proposalDigest !== proposal.digest ||
    plan.steps.length !== proposal.steps.length
  )
    throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
  managerGraphGroups(plan.steps);
  const placement = (step: ManagerProposal["steps"][number]) => [
    step.hostId,
    step.projectId,
    step.workspaceId,
  ];
  const allocation = (step: ManagerProposal["steps"][number]) => [
    ...placement(step),
    step.resource,
  ];
  for (const step of plan.steps) {
    const old = proposal.steps.find((value) => value.id === step.id);
    if (
      !old ||
      step.specialistId === proposal.reviewer.specialistId ||
      !proposal.steps.some(
        (value) => managerDigest(allocation(value)) === managerDigest(allocation(step)),
      ) ||
      !step.completionCriteria.every((criterion) => old.completionCriteria.includes(criterion)) ||
      !old.completionCriteria.every((criterion) => step.completionCriteria.includes(criterion)) ||
      step.dependencyFailure !== old.dependencyFailure ||
      step.expectedOutputs.some(
        (output) =>
          !proposal.steps.some(
            (value) =>
              managerDigest(placement(value)) === managerDigest(placement(step)) &&
              value.expectedOutputs.includes(output),
          ),
      ) ||
      step.expectedOutputs.length !== old.expectedOutputs.length
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
  }
}

export { managerProducerQueueTaskId } from "./queue-identity.js";
