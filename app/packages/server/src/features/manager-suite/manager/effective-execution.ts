import type { ManagerDeliverable, ManagerProposal, ManagerTask } from "@getpaseo/protocol/manager";
import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";
import type { ManagerExecutionPlan } from "./execution-plan/index.js";
import type { StoredManagerTask } from "./store.js";
import { managerPeerExecutionRef } from "../manager-peer-execution/index.js";
import { assertManagerAdaptation } from "./adaptation.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";

export interface ManagerEffectiveExecution {
  task: ManagerTask;
  approvedEnvelope: ManagerProposal;
  execution: ManagerPeerExecutionRef;
  plan?: ManagerExecutionPlan;
  steps: ManagerProposal["steps"];
}

/** The full original global envelope owns the digest. A local projection never replaces it. */
export function managerEffectiveExecution(stored: StoredManagerTask): ManagerEffectiveExecution {
  const original = stored.approvedEnvelope;
  if (
    !original ||
    !stored.task.approved ||
    stored.task.approved.proposalRevision !== original.revision ||
    stored.task.approved.proposalDigest !== original.digest ||
    managerDigest(stored.task.proposal) !== managerDigest(original)
  )
    throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
  const plan = stored.executionPlan;
  if (plan) assertManagerAdaptation(original, plan);
  const generation = plan?.generation ?? 0;
  if ((stored.task.executionGeneration ?? 0) !== generation)
    throw new ManagerError("MANAGER_RESULT_STALE");
  return {
    task: stored.task,
    approvedEnvelope: original,
    plan,
    execution: managerPeerExecutionRef({ proposal: original, generation, plan }),
    steps: plan?.steps ?? original.steps,
  };
}

/** Byte identity only. Changes to timestamp, file reference, actor or presentation cannot unlock a new review. */
export function managerOutputContentDigest(outputs: readonly ManagerDeliverable[]): string {
  const values = outputs.map((output) => [
    output.hostId,
    output.projectId,
    output.workspaceId,
    output.path,
    output.digest,
  ]);
  values.sort((a, b) => {
    const left = JSON.stringify(a),
      right = JSON.stringify(b);
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });
  return managerDigest(values);
}
