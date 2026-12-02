import { createHash } from "node:crypto";
import type { ManagerPlacement, ManagerTask } from "@getpaseo/protocol/manager";
import type { ManagerExecutionWitness } from "../manager/native-evidence/index.js";
import {
  createManagerReviewPrompt,
  createManagerReviewRequest,
  ManagerReviewVerdictSchema,
  managerNativeConversationKey,
} from "../manager-review/index.js";
import {
  managerPeerDigest,
  managerPeerEnvelopeDigest,
  ManagerPeerError,
} from "../manager-peer/index.js";
import type { ManagerPeerEvidencePacket, ManagerPeerReviewPacket } from "./schema.js";

const deny = () => {
  throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
};
const digestText = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

export function assertManagerPeerWitness(
  placement: ManagerPlacement,
  witness: ManagerExecutionWitness,
): void {
  if (
    witness.hostId !== placement.hostId ||
    witness.agentId !== placement.agentId ||
    witness.turnId !== witness.terminal.turnId ||
    witness.terminal.status !== "completed" ||
    witness.user.epoch !== witness.assistant.epoch ||
    witness.user.sequence >= witness.assistant.sequence ||
    witness.assistant.textDigest !== digestText(witness.assistant.text) ||
    witness.user.textDigest !== witness.promptDigest
  )
    deny();
}

function nativeKey(placement: ManagerPlacement, witness: ManagerExecutionWitness): string {
  const key = managerNativeConversationKey({
    placement,
    availability: "available",
    conversation: witness.conversation,
  });
  if (!key) deny();
  return key!;
}

function assertAssociation(packet: ManagerPeerEvidencePacket): void {
  const { binding, association, coreTask } = packet;
  if (
    association.aliasTargetTaskId !== binding.targetTaskId ||
    association.sourceTaskId !== binding.sourceTaskId ||
    association.sourceProposalRevision !== binding.proposalRevision ||
    association.sourceProposalDigest !== binding.proposalDigest ||
    association.sourceEnvelopeDigest !== binding.envelopeDigest ||
    association.coreTaskId !== coreTask.id ||
    association.coreProposalRevision !== coreTask.proposal.revision ||
    association.coreProposalDigest !== coreTask.proposal.digest ||
    !coreTask.approved ||
    coreTask.approved.proposalRevision !== coreTask.proposal.revision ||
    coreTask.approved.proposalDigest !== coreTask.proposal.digest
  )
    deny();
}

function assertProducer(
  placement: ManagerPlacement,
  witness: ManagerExecutionWitness,
  packet: ManagerPeerEvidencePacket,
): void {
  assertManagerPeerWitness(placement, witness);
  const global = packet.kind === "review" && packet.reviewScope === "source-global";
  const task = global ? packet.reviewedTask : packet.coreTask;
  if (
    !global &&
    (placement.hostId !== packet.binding.targetHostId ||
      placement.projectId !== packet.binding.targetProjectId ||
      placement.workspaceId !== packet.binding.targetWorkspaceId)
  )
    deny();
  if (
    !task.proposal.steps.some(
      (step) =>
        step.hostId === placement.hostId &&
        step.projectId === placement.projectId &&
        step.workspaceId === placement.workspaceId &&
        step.resource.provider === witness.conversation.provider,
    )
  )
    deny();
}

function assertInspectionTask(packet: ManagerPeerEvidencePacket): void {
  const inspected = packet.kind === "review" ? packet.reviewedTask : packet.coreTask;
  if (
    ["cancelled", "failed", "proposed", "awaiting_approval"].includes(packet.coreTask.state) ||
    ["cancelled", "failed", "proposed", "awaiting_approval"].includes(inspected.state)
  )
    deny();
  // The existing owner validates every content/output/source/limitation digest and all bounded coverage.
  createManagerReviewRequest(inspected, packet.inspection.attemptId, packet.inspection);
  for (const output of packet.inspection.outputs) {
    if (output.deliverable.availability !== "available") deny();
    if (
      !packet.producerPlacements.some(
        (placement) =>
          placement.hostId === output.deliverable.hostId &&
          placement.projectId === output.deliverable.projectId &&
          placement.workspaceId === output.deliverable.workspaceId &&
          placement.agentId === output.deliverable.agentId,
      )
    )
      deny();
  }
}

export function assertManagerPeerPacket(packet: ManagerPeerEvidencePacket): string[] {
  assertAssociation(packet);
  if (packet.producerPlacements.length !== packet.producerWitnesses.length) deny();
  const placementKeys = packet.producerPlacements.map((placement, index) =>
    managerPeerDigest({
      placement,
      queueTaskId: packet.producerWitnesses[index]!.queueTaskId,
      messageId: packet.producerWitnesses[index]!.messageId,
    }),
  );
  if (new Set(placementKeys).size !== placementKeys.length) deny();
  const producerKeys = packet.producerPlacements.map((placement, index) => {
    const witness = packet.producerWitnesses[index]!;
    assertProducer(placement, witness, packet);
    return nativeKey(placement, witness);
  });
  assertInspectionTask(packet);
  if (packet.kind === "review") assertReview(packet, producerKeys);
  return producerKeys;
}

function assertReviewedTask(packet: ManagerPeerReviewPacket): void {
  const { reviewedTask: task } = packet;
  const binding = packet.binding;
  if (packet.reviewScope === "source-global") {
    if (
      task.id !== binding.sourceTaskId ||
      task.managerId !== binding.sourceManagerId ||
      task.proposal.revision !== binding.proposalRevision ||
      task.proposal.digest !== binding.proposalDigest
    )
      deny();
    if (
      managerPeerEnvelopeDigest({
        version: 1,
        sourceHostId: binding.sourceHostId,
        sourcePin: binding.sourcePin,
        targetHostId: binding.targetHostId,
        targetPin: binding.targetPin,
        targetProjectId: binding.targetProjectId,
        targetWorkspaceId: binding.targetWorkspaceId,
        task: {
          id: task.id,
          managerId: task.managerId,
          request: task.request,
          outcome: task.outcome,
          proposal: task.proposal,
          approved: task.approved!,
        },
      }) !== binding.envelopeDigest
    )
      deny();
  } else if (
    task.id !== packet.coreTask.id ||
    task.proposal.digest !== packet.coreTask.proposal.digest ||
    task.resultRevision !== packet.coreTask.resultRevision
  )
    deny();
}

function assertReviewer(packet: ManagerPeerReviewPacket, producerKeys: string[]): void {
  const { reviewedTask: task, reviewerPlacement, reviewerWitness: witness } = packet;
  const allocation = task.proposal.reviewer;
  if (
    reviewerPlacement.hostId !== allocation.hostId ||
    reviewerPlacement.projectId !== allocation.projectId ||
    reviewerPlacement.workspaceId !== allocation.workspaceId ||
    witness.conversation.provider !== allocation.resource.provider
  )
    deny();
  assertManagerPeerWitness(reviewerPlacement, witness);
  if (
    producerKeys.includes(nativeKey(reviewerPlacement, witness)) ||
    packet.producerPlacements.some(
      (producer) =>
        producer.hostId === reviewerPlacement.hostId &&
        producer.agentId === reviewerPlacement.agentId,
    )
  )
    deny();
}

function assertReviewVerdict(packet: ManagerPeerReviewPacket): void {
  const { reviewedTask: task, inspection, reviewerWitness: witness } = packet;
  const request = createManagerReviewRequest(task, inspection.attemptId, inspection);
  const objective = createManagerReviewPrompt(task, inspection.attemptId, inspection);
  if (
    witness.queueTaskId !== inspection.attemptId ||
    witness.objectiveDigest !== digestText(objective) ||
    witness.promptDigest !== digestText(packet.committedPrompt) ||
    witness.user.textDigest !== digestText(packet.committedPrompt) ||
    !packet.committedPrompt.includes(objective)
  )
    deny();
  const verdict = ManagerReviewVerdictSchema.parse(JSON.parse(witness.assistant.text));
  const { verdict: status, summary, ...actualRequest } = verdict;
  if (managerPeerDigest(request) !== managerPeerDigest(actualRequest)) deny();
  assertPublishedReview(packet, status, summary, request.outputDigests);
}

function assertPublishedReview(
  packet: ManagerPeerReviewPacket,
  status: "passed" | "needs_rework",
  summary: string,
  outputDigests: string[],
): void {
  const {
    review,
    inspection,
    reviewedTask: task,
    reviewerPlacement,
    reviewerWitness: witness,
  } = packet;
  if (
    review.attemptId !== inspection.attemptId ||
    review.resultRevision !== task.resultRevision ||
    review.status !== status ||
    review.turnId !== witness.turnId ||
    review.itemId !== witness.assistant.itemId ||
    review.completedAt !== witness.completedAt ||
    !review.evidenceDigest ||
    managerPeerDigest(review.reviewer) !== managerPeerDigest(reviewerPlacement) ||
    managerPeerDigest(review.outputDigests) !== managerPeerDigest(outputDigests)
  )
    deny();
  const limited = inspection.sourceLimited || inspection.outputs.some((output) => output.limited);
  const expectedSummary = limited
    ? `${summary.slice(0, 1700)} Review covers bounded stored content; omitted content remains unverified.`
    : summary;
  if (
    review.summary !== expectedSummary ||
    (status === "passed" && inspection.outputs.some((output) => !output.passages.length))
  )
    deny();
}

function assertReview(packet: ManagerPeerReviewPacket, producerKeys: string[]): void {
  assertReviewedTask(packet);
  assertReviewer(packet, producerKeys);
  assertReviewVerdict(packet);
}

export function managerPeerTaskWorkDigest(task: ManagerTask): string {
  return managerPeerDigest({
    id: task.id,
    managerId: task.managerId,
    request: task.request,
    outcome: task.outcome,
    proposal: {
      ...task.proposal,
      sourceEvidence: task.proposal.sourceEvidence.map(({ readAt: _readAt, ...source }) => source),
    },
    approved: task.approved,
    resultRevision: task.resultRevision,
    deliverables: task.deliverables,
  });
}

export function managerPeerEvidencePacketDigest(packet: ManagerPeerEvidencePacket): string {
  return managerPeerDigest({
    ...packet,
    coreTask: managerPeerTaskWorkDigest(packet.coreTask),
    ...(packet.kind === "review"
      ? { reviewedTask: managerPeerTaskWorkDigest(packet.reviewedTask) }
      : {}),
  });
}
