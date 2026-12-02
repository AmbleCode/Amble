import { managerDigest } from "./digest.js";

/** Generation zero retains the original admitted native queue identities. */
export function managerProducerQueueTaskId(
  taskId: string,
  proposalRevision: number,
  stepId: string,
  generation = 0,
): string {
  return `manager:${managerDigest(generation === 0 ? [taskId, proposalRevision, stepId] : [taskId, proposalRevision, stepId, "execution-generation", generation])}`;
}
