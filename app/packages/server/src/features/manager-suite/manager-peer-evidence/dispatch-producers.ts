import { createHash } from "node:crypto";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";
import type { ManagerPeerReviewDispatch } from "./schema.js";
import { assertManagerPeerWitness } from "./validation.js";

const deny = () => {
  throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
};
const textDigest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** Native source signing and target final authority still own current queue/step associations. */
export function assertManagerPeerDispatchProducers(packet: ManagerPeerReviewDispatch): void {
  const {
    sourceTask: task,
    producerStepIds: stepIds,
    producerPlacements: placements,
    producerWitnesses: witnesses,
  } = packet;
  if (
    stepIds.length !== witnesses.length ||
    placements.length !== witnesses.length ||
    witnesses.length !== task.proposal.steps.length ||
    new Set(stepIds).size !== stepIds.length
  )
    deny();
  const covered = new Set<string>();
  const dispatches = new Set<string>();
  const selected = placements.map((placement, index) => {
    const witness = witnesses[index]!;
    assertManagerPeerWitness(placement, witness);
    const step = task.proposal.steps.find((candidate) => candidate.id === stepIds[index]);
    if (
      !step ||
      !(
        step.hostId === placement.hostId &&
        step.projectId === placement.projectId &&
        step.workspaceId === placement.workspaceId &&
        step.resource.provider === witness.conversation.provider &&
        textDigest(step.objective) === witness.objectiveDigest
      )
    )
      deny();
    const identity = managerPeerDigest({
      hostId: placement.hostId,
      queueTaskId: witness.queueTaskId,
      messageId: witness.messageId,
    });
    if (covered.has(step!.id) || dispatches.has(identity)) deny();
    covered.add(step!.id);
    dispatches.add(identity);
    return { placement, step: step! };
  });
  for (const output of task.deliverables) {
    if (
      output.availability !== "available" ||
      !selected.some(
        ({ placement, step }) =>
          placement.hostId === output.hostId &&
          placement.projectId === output.projectId &&
          placement.workspaceId === output.workspaceId &&
          placement.agentId === output.agentId &&
          step.expectedOutputs.includes(output.path),
      )
    )
      deny();
  }
}
