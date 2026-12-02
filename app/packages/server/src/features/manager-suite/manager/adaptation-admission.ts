import type { StoredManagerTask } from "./store.js";
import { assertManagerAdaptation } from "./adaptation.js";
import { managerDigest } from "./digest.js";
import { managerOutputContentDigest } from "./effective-execution.js";
import { ManagerError } from "./errors.js";

/** Host-only ownership of one metadata operation in the existing task drain. */
export interface ManagerAdaptationAdmission {
  assertCurrent(): void;
  assertCanAdapt(): void;
  assertAppliedCurrent(successor: StoredManagerTask): void;
}

export function assertAdaptationSuccessor(
  before: StoredManagerTask,
  after: StoredManagerTask,
  requestId: string,
): void {
  const plan = after.executionPlan;
  if (!plan || !before.approvedEnvelope) throw new ManagerError("MANAGER_REVISION_CONFLICT");
  assertManagerAdaptation(before.approvedEnvelope, plan);
  if (
    plan.generation !== (before.executionPlan?.generation ?? 0) + 1 ||
    plan.requestId !== requestId ||
    plan.previousOutputsDigest !== managerDigest(before.task.deliverables) ||
    !Number.isFinite(Date.parse(after.task.updatedAt)) ||
    managerDigest(after) !==
      managerDigest({
        ...before,
        executionPlan: plan,
        repairContentDigest: managerOutputContentDigest(before.task.deliverables),
        task: {
          ...before.task,
          executionGeneration: plan.generation,
          revision: before.task.revision + 1,
          resultRevision: before.task.resultRevision + 1,
          state: "queued",
          queue: undefined,
          review: undefined,
          failure: undefined,
          updatedAt: after.task.updatedAt,
        },
      })
  )
    throw new ManagerError("MANAGER_REVISION_CONFLICT");
}
