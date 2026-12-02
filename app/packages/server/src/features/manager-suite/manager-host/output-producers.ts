import type { ManagerProposalStep } from "@getpaseo/protocol/manager";
import {
  ManagerError,
  managerDigest,
  type ManagerRemoteInput,
  type ManagerPlacementInspection,
} from "../manager/index.js";

export interface OutputReference {
  hostId: string;
  projectId: string;
  workspaceId: string;
  path: string;
}
type Receipt = ManagerRemoteInput["dependencies"][number];
function dependsOn(
  step: ManagerProposalStep,
  earlierId: string,
  steps: ManagerProposalStep[],
): boolean {
  const pending = [...step.dependencyIds];
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === earlierId) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(...(steps.find((candidate) => candidate.id === id)?.dependencyIds ?? []));
  }
  return false;
}
export function resolveManagerOutputProducer(
  steps: ManagerProposalStep[],
  target: OutputReference,
  producers: ManagerPlacementInspection[],
  receipt: (stepId: string) => Receipt | undefined,
): Receipt {
  const candidates = steps
    .filter(
      (step) =>
        step.hostId === target.hostId &&
        step.projectId === target.projectId &&
        step.workspaceId === target.workspaceId &&
        step.expectedOutputs.includes(target.path),
    )
    .flatMap((step) => {
      const actual = receipt(step.id);
      return actual &&
        producers.some((producer) => managerDigest(producer) === managerDigest(actual.inspection))
        ? [{ step, actual }]
        : [];
    });
  const latest = candidates.filter(
    (candidate) => !candidates.some((other) => dependsOn(other.step, candidate.step.id, steps)),
  );
  if (latest.length !== 1) throw new ManagerError("MANAGER_SCOPE_INVALID");
  return latest[0]!.actual;
}
export function completedManagerOutputPaths(
  steps: ManagerProposalStep[],
  producers: ManagerPlacementInspection[],
  receipt: (stepId: string) => Receipt | undefined,
): OutputReference[] {
  return steps.flatMap((step) => {
    const actual = receipt(step.id);
    if (
      !actual ||
      !producers.some((producer) => managerDigest(producer) === managerDigest(actual.inspection))
    )
      return [];
    return step.expectedOutputs.map((path) => ({
      hostId: step.hostId,
      projectId: step.projectId,
      workspaceId: step.workspaceId,
      path,
    }));
  });
}
