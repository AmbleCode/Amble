import { MANAGER_PEER_PRIVATE_EVIDENCE_BYTES } from "@getpaseo/protocol/manager-peer-evidence";
import type { ManagerPeerPayload } from "@getpaseo/protocol/manager-peer";
import { createManagerReviewPrompt, createManagerReviewRequest } from "../manager-review/index.js";
import {
  managerPeerDigest,
  managerPeerEnvelopeDigest,
  ManagerPeerError,
  type ManagerPeerGrant,
} from "../manager-peer/index.js";
import { ManagerPeerReviewDispatchSchema, type ManagerPeerReviewDispatch } from "./schema.js";
import { assertManagerPeerDispatchProducers } from "./dispatch-producers.js";

export function managerPeerReviewDispatchDigest(packet: ManagerPeerReviewDispatch): string {
  const { packetDigest: _digest, ...body } = ManagerPeerReviewDispatchSchema.parse(packet);
  return managerPeerDigest(body);
}

/** The source native preparation owner must persist this packet before the constrained proof can be produced. */
export function sealManagerPeerReviewDispatch(
  packet: Omit<ManagerPeerReviewDispatch, "packetDigest">,
): ManagerPeerReviewDispatch {
  const candidate = { ...packet, packetDigest: "0".repeat(64) };
  candidate.packetDigest = managerPeerReviewDispatchDigest(candidate);
  return ManagerPeerReviewDispatchSchema.parse(candidate);
}

function assertAssociation(packet: ManagerPeerReviewDispatch, grant: ManagerPeerGrant): void {
  const association = packet.association;
  if (
    association.aliasTargetTaskId !== grant.binding.targetTaskId ||
    association.sourceTaskId !== grant.binding.sourceTaskId ||
    association.sourceProposalRevision !== grant.binding.proposalRevision ||
    association.sourceProposalDigest !== grant.binding.proposalDigest ||
    association.sourceEnvelopeDigest !== grant.binding.envelopeDigest
  )
    throw new Error();
  const reviewer = packet.sourceTask.proposal.reviewer;
  if (
    reviewer.hostId !== grant.binding.targetHostId ||
    reviewer.projectId !== grant.binding.targetProjectId ||
    reviewer.workspaceId !== grant.binding.targetWorkspaceId
  )
    throw new Error();
}

export function validateManagerPeerReviewDispatch(
  value: unknown,
  grant: ManagerPeerGrant,
  payload: Extract<ManagerPeerPayload, { operation: "acceptReview" | "resumeReview" }>,
): ManagerPeerReviewDispatch {
  try {
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES)
      throw new Error();
    const packet = ManagerPeerReviewDispatchSchema.parse(value);
    if (["cancelled", "failed", "proposed", "awaiting_approval"].includes(packet.sourceTask.state))
      throw new Error();
    if (
      managerPeerDigest(packet.binding) !== managerPeerDigest(grant.binding) ||
      packet.packetDigest !== payload.packetDigest ||
      managerPeerReviewDispatchDigest(packet) !== packet.packetDigest ||
      packet.attemptId !== payload.attemptId ||
      packet.sourceTask.resultRevision !== payload.resultRevision ||
      packet.inspection.attemptId !== packet.attemptId ||
      packet.sourceTask.id !== grant.binding.sourceTaskId ||
      packet.sourceTask.managerId !== grant.binding.sourceManagerId
    )
      throw new Error();
    const task = packet.sourceTask;
    const actualEnvelope = {
      id: task.id,
      managerId: task.managerId,
      request: task.request,
      outcome: task.outcome,
      proposal: task.proposal,
      approved: task.approved,
    };
    if (
      managerPeerEnvelopeDigest({
        ...grant.enrollment,
        task: actualEnvelope as typeof grant.enrollment.task,
      }) !== grant.binding.envelopeDigest
    )
      throw new Error();
    assertAssociation(packet, grant);
    assertManagerPeerDispatchProducers(packet);
    createManagerReviewRequest(task, packet.attemptId, packet.inspection);
    if (createManagerReviewPrompt(task, packet.attemptId, packet.inspection) !== packet.objective)
      throw new Error();
    return packet;
  } catch {
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
}
