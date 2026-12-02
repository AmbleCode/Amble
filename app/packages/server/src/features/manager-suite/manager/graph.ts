import type { ManagerProposalStep } from "@getpaseo/protocol/manager";
import { validateTaskGraph } from "../../../server/agent/multitask-team/index.js";
import { managerDigest } from "./digest.js";

/** Connected dependencies stay in one existing queue graph; independent groups may retain different parents. */
export function managerGraphGroups(steps: ManagerProposalStep[]): ManagerProposalStep[][] {
  validateTaskGraph(
    steps.map((step) => ({
      id: managerDigest(step.id),
      agentId: managerDigest(step.specialistId),
      objective: step.objective,
      dependsOn: step.dependencyIds.map(managerDigest),
    })),
  );
  const remaining = new Set(steps.map((step) => step.id));
  const groups: ManagerProposalStep[][] = [];
  for (const step of steps) {
    if (!remaining.delete(step.id)) continue;
    const group = [step];
    const ids = new Set([step.id]);
    for (let index = 0; index < group.length; index++)
      for (const candidate of steps)
        if (
          remaining.has(candidate.id) &&
          (candidate.dependencyIds.some((id) => ids.has(id)) ||
            group[index].dependencyIds.includes(candidate.id))
        ) {
          remaining.delete(candidate.id);
          ids.add(candidate.id);
          group.push(candidate);
        }
    groups.push(group);
  }
  return groups;
}
