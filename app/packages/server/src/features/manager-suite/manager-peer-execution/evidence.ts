import type { ManagerTask } from "@getpaseo/protocol/manager";
import { MANAGER_PEER_PRIVATE_EVIDENCE_BYTES } from "@getpaseo/protocol/manager-peer-evidence";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";
import {
  assertManagerPeerWitness,
  managerPeerTaskWorkDigest,
} from "../manager-peer-evidence/index.js";
import {
  createManagerReviewRequest,
  createManagerExecutionReviewRequest,
  createManagerExecutionReviewPrompt,
  ManagerReviewVerdictSchema,
  managerNativeConversationKey,
} from "../manager-review/index.js";
import {
  ManagerPeerExecutionEvidenceSchema,
  type ManagerPeerExecutionEvidencePacket,
  type ManagerPeerExecutionReviewPacket,
} from "./schema.js";
import {
  assertManagerPeerExecutionAssociation,
  assertManagerPeerExecutionOutputs,
  createManagerPeerExecutionReviewContext,
  managerPeerPacketIdentity,
} from "./validation.js";
import {
  assertManagerPeerTerminalSet,
  managerPeerEffectiveSteps,
  managerPeerTerminalNativeKey,
  managerPeerTextDigest,
} from "./terminal.js";
import type {
  ManagerPeerExecutionEvidencePorts,
  ManagerPeerExecutionEvidenceAuthority,
  ManagerPeerVerifiedExecutionEvidence,
} from "./contracts.js";

const deny = (): never => {
  throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
};
function parse(value: unknown): ManagerPeerExecutionEvidencePacket {
  try {
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES)
      throw new Error();
    return ManagerPeerExecutionEvidenceSchema.parse(value);
  } catch {
    throw new ManagerPeerError("MANAGER_PEER_INVALID_REQUEST");
  }
}
export function managerPeerExecutionEvidenceDigest(
  packet: ManagerPeerExecutionEvidencePacket,
): string {
  return managerPeerDigest({
    ...packet,
    sourceTask: managerPeerTaskWorkDigest(packet.sourceTask),
    coreTask: managerPeerTaskWorkDigest(packet.coreTask),
  });
}
function assertCore(packet: ManagerPeerExecutionEvidencePacket): void {
  assertManagerPeerExecutionAssociation(packet);
  const { coreTask: task, association } = packet;
  if (
    task.id !== association.coreTaskId ||
    task.proposal.revision !== association.coreProposalRevision ||
    task.proposal.digest !== association.coreProposalDigest ||
    !task.approved ||
    task.approved.proposalRevision !== task.proposal.revision ||
    task.approved.proposalDigest !== task.proposal.digest ||
    (task.executionGeneration ?? 0) !== packet.execution.generation ||
    ["cancelled", "proposed", "awaiting_approval"].includes(task.state)
  )
    deny();
}
function assertReview(packet: ManagerPeerExecutionReviewPacket, keys: string[]): void {
  const { sourceTask: task, reviewerPlacement: placement, reviewerWitness: witness } = packet;
  if (!["in_review", "ready", "complete"].includes(task.state)) deny();
  const allocation = task.proposal.reviewer;
  if (
    placement.hostId !== allocation.hostId ||
    placement.projectId !== allocation.projectId ||
    placement.workspaceId !== allocation.workspaceId ||
    placement.hostId !== packet.binding.targetHostId ||
    placement.projectId !== packet.binding.targetProjectId ||
    placement.workspaceId !== packet.binding.targetWorkspaceId ||
    witness.conversation.provider !== allocation.resource.provider ||
    witness.parentId !== placement.parentAgentId
  )
    deny();
  assertManagerPeerWitness(placement, witness);
  const key = managerNativeConversationKey({
    placement,
    availability: "available",
    conversation: witness.conversation,
  });
  if (
    !key ||
    keys.includes(key) ||
    packet.producerTerminals.some(
      (entry) =>
        entry.placement.hostId === placement.hostId &&
        entry.placement.agentId === placement.agentId,
    )
  )
    deny();
  assertReviewVerdict(packet);
}

function assertReviewVerdict(packet: ManagerPeerExecutionReviewPacket): void {
  const { sourceTask: task, inspection, reviewerWitness: witness } = packet;
  const context = createManagerPeerExecutionReviewContext(
    managerPeerPacketIdentity(packet),
    packet.producerTerminals,
  );
  const request = createManagerExecutionReviewRequest(
    task,
    inspection.attemptId,
    inspection,
    context,
  );
  const objective = createManagerExecutionReviewPrompt(
    task,
    inspection.attemptId,
    inspection,
    context,
  );
  if (
    witness.queueTaskId !== inspection.attemptId ||
    witness.objectiveDigest !== managerPeerTextDigest(objective) ||
    witness.promptDigest !== managerPeerTextDigest(packet.committedPrompt) ||
    witness.user.textDigest !== witness.promptDigest ||
    !packet.committedPrompt.includes(objective)
  )
    deny();
  const verdict = ManagerReviewVerdictSchema.parse(JSON.parse(witness.assistant.text));
  const { verdict: status, summary, ...actual } = verdict;
  if (managerPeerDigest(actual) !== managerPeerDigest(request)) deny();
  assertPublishedReview(packet, request, status, summary);
}

function assertPublishedReview(
  packet: ManagerPeerExecutionReviewPacket,
  request: ReturnType<typeof createManagerExecutionReviewRequest>,
  status: "passed" | "needs_rework",
  summary: string,
): void {
  const {
    sourceTask: task,
    inspection,
    reviewerWitness: witness,
    review,
    reviewerPlacement: placement,
  } = packet;
  if (
    review.attemptId !== inspection.attemptId ||
    review.resultRevision !== task.resultRevision ||
    review.status !== status ||
    review.turnId !== witness.turnId ||
    review.itemId !== witness.assistant.itemId ||
    review.completedAt !== witness.completedAt ||
    review.evidenceDigest !== managerPeerTextDigest(witness.assistant.text) ||
    managerPeerDigest(review.reviewer) !== managerPeerDigest(placement) ||
    managerPeerDigest(review.outputDigests) !== managerPeerDigest(request.outputDigests)
  )
    deny();
  const limited = inspection.sourceLimited || inspection.outputs.some((output) => output.limited);
  if (
    review.summary !==
      (limited
        ? `${summary.slice(0, 1700)} Review covers bounded stored content; omitted content remains unverified.`
        : summary) ||
    (status === "passed" && inspection.outputs.some((output) => !output.passages.length))
  )
    deny();
}
export function assertManagerPeerExecutionEvidence(
  packet: ManagerPeerExecutionEvidencePacket,
): string[] {
  assertCore(packet);
  const identity = managerPeerPacketIdentity(packet);
  const steps = managerPeerEffectiveSteps(identity);
  const entries = packet.producerTerminals;
  if (packet.kind === "execution-review") {
    assertManagerPeerTerminalSet(
      entries,
      identity,
      steps.map((step) => step.id),
    );
    assertManagerPeerExecutionOutputs(packet.sourceTask, identity, entries);
  } else {
    if (
      entries.some(
        (entry) =>
          entry.placement.hostId !== packet.binding.targetHostId ||
          entry.placement.projectId !== packet.binding.targetProjectId ||
          entry.placement.workspaceId !== packet.binding.targetWorkspaceId ||
          entry.owner.coreTaskId !== packet.association.coreTaskId ||
          entry.owner.proposalRevision !== packet.association.coreProposalRevision ||
          entry.owner.proposalDigest !== packet.association.coreProposalDigest,
      )
    )
      deny();
    assertManagerPeerTerminalSet(
      entries,
      identity,
      entries.map((entry) => entry.stepId),
    );
    assertManagerPeerExecutionOutputs(packet.coreTask, identity, entries);
    createManagerReviewRequest(packet.coreTask, packet.inspection.attemptId, packet.inspection);
  }
  const keys = entries.map(managerPeerTerminalNativeKey);
  if (packet.kind === "execution-review") assertReview(packet, keys);
  return keys;
}

/** Private evidence qualification only; actual semantic/native stores and transport freshness remain injected. */
export function createManagerPeerExecutionEvidenceVerifier(
  ports: ManagerPeerExecutionEvidencePorts,
) {
  const current = (authority: ManagerPeerExecutionEvidenceAuthority) => {
    if (authority.signal?.aborted) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    authority.assertCurrent();
  };
  async function verify(
    value: unknown,
    authority: ManagerPeerExecutionEvidenceAuthority,
  ): Promise<ManagerPeerVerifiedExecutionEvidence> {
    if (!ports.readCurrent || !ports.validateExecution || !ports.assertEvidenceCurrent)
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    current(authority);
    const packet = parse(value);
    let keys: string[];
    try {
      keys = assertManagerPeerExecutionEvidence(packet);
    } catch {
      return deny();
    }
    const native = await ports.validateExecution(packet, authority);
    current(authority);
    native.assertCurrent();
    await authority.recheck();
    current(authority);
    native.assertCurrent();
    const actualValue = await ports.readCurrent(packet, authority);
    current(authority);
    native.assertCurrent();
    if (!actualValue) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const actual = parse(actualValue);
    try {
      assertManagerPeerExecutionEvidence(actual);
    } catch {
      return deny();
    }
    const evidenceDigest = managerPeerExecutionEvidenceDigest(packet);
    if (managerPeerExecutionEvidenceDigest(actual) !== evidenceDigest) return deny();
    await authority.recheck();
    current(authority);
    native.assertCurrent();
    ports.assertEvidenceCurrent(actual, authority);
    current(authority);
    native.assertCurrent();
    return Object.freeze({
      packet: structuredClone(actual),
      producerNativeKeys: Object.freeze(keys),
      evidenceDigest,
    }) as ManagerPeerVerifiedExecutionEvidence;
  }
  return {
    verify,
    async verifySourceReview(
      value: unknown,
      sourceTask: ManagerTask,
      authority: ManagerPeerExecutionEvidenceAuthority,
    ) {
      const verified = await verify(value, authority);
      if (
        verified.packet.kind !== "execution-review" ||
        !["in_review", "ready", "complete"].includes(sourceTask.state) ||
        managerPeerTaskWorkDigest(verified.packet.sourceTask) !==
          managerPeerTaskWorkDigest(sourceTask) ||
        (sourceTask.executionGeneration ?? 0) !== verified.packet.execution.generation
      )
        return deny();
      ports.assertEvidenceCurrent!(verified.packet, authority);
      current(authority);
      return verified;
    },
  };
}
