import type { ZodType } from "zod";
import {
  type ManagerPeerEnrollment,
  type ManagerPeerEvidence,
  type ManagerPeerPayload,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerGrant } from "./contracts.js";
import { assertManagerPeerBytes, managerPeerDigest } from "./digest.js";
import { ManagerPeerError } from "./errors.js";

export function parseManagerPeer<T>(schema: ZodType<T>, value: unknown, bytes: number): T {
  try {
    assertManagerPeerBytes(value, bytes);
    return schema.parse(value);
  } catch {
    throw new ManagerPeerError("MANAGER_PEER_INVALID_REQUEST");
  }
}

export function managerPeerPlacementMatches(
  enrollment: ManagerPeerEnrollment,
  placement: { hostId: string; projectId: string; workspaceId: string },
): boolean {
  return (
    placement.hostId === enrollment.targetHostId &&
    placement.projectId === enrollment.targetProjectId &&
    placement.workspaceId === enrollment.targetWorkspaceId
  );
}

export function assertManagerPeerEnrollmentScope(enrollment: ManagerPeerEnrollment): void {
  const { proposal } = enrollment.task;
  const projects = proposal.projects.filter((project) =>
    managerPeerPlacementMatches(enrollment, project),
  );
  if (
    projects.length !== 1 ||
    (!hasLocalWork(enrollment) &&
      !proposal.sources.some((source) => managerPeerPlacementMatches(enrollment, source)))
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if (
    new Set(proposal.steps.map((step) => step.id)).size !== proposal.steps.length ||
    new Set(proposal.sources.map((source) => source.id)).size !== proposal.sources.length
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}

function hasLocalWork(enrollment: ManagerPeerEnrollment): boolean {
  return (
    enrollment.task.proposal.steps.some((step) => managerPeerPlacementMatches(enrollment, step)) ||
    managerPeerPlacementMatches(enrollment, enrollment.task.proposal.reviewer)
  );
}

export function assertManagerPeerPayloadScope(
  grant: ManagerPeerGrant,
  payload: ManagerPeerPayload,
): void {
  const { enrollment } = grant;
  const { proposal } = enrollment.task;
  if (
    !hasLocalWork(enrollment) &&
    !["discover", "selectedKnowledge", "issuerLease"].includes(payload.operation)
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if (payload.operation === "acceptSubgraph" || payload.operation === "resumeSubgraph") {
    // Effective placement is proved by the private execution packet + native plan owner below.
    const steps = payload.execution
      ? proposal.steps
      : proposal.steps.filter((step) => managerPeerPlacementMatches(enrollment, step));
    if (
      !payload.stepIds.length ||
      new Set(payload.stepIds).size !== payload.stepIds.length ||
      payload.stepIds.some((id) => !steps.some((step) => step.id === id))
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
  if (payload.operation === "selectedKnowledge") {
    const sources = proposal.sources.filter((source) =>
      managerPeerPlacementMatches(enrollment, source),
    );
    if (payload.sourceIds.some((id) => !sources.some((source) => source.id === id)))
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
}

function assertPlacement(
  grant: ManagerPeerGrant,
  placement: { hostId: string; projectId: string; workspaceId: string },
): void {
  if (!managerPeerPlacementMatches(grant.enrollment, placement))
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}

function assertDiscovery(
  grant: ManagerPeerGrant,
  evidence: Extract<ManagerPeerEvidence, { kind: "discovery" }>,
): void {
  for (const project of evidence.projects) {
    assertPlacement(grant, project);
    for (const source of project.sources) {
      assertPlacement(grant, source);
      if (
        !grant.enrollment.task.proposal.sources.some(
          (selected) => managerPeerDigest(selected) === managerPeerDigest(source),
        )
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    }
  }
}

function assertKnowledge(
  grant: ManagerPeerGrant,
  payload: Extract<ManagerPeerPayload, { operation: "selectedKnowledge" }>,
  evidence: Extract<ManagerPeerEvidence, { kind: "knowledge" }>,
): void {
  if (new Set(evidence.sources.map((source) => source.sourceId)).size !== evidence.sources.length)
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  for (const source of evidence.sources) {
    assertPlacement(grant, source);
    const selected = grant.enrollment.task.proposal.sources.find(
      (item) => item.id === source.sourceId,
    );
    if (
      !payload.sourceIds.includes(source.sourceId) ||
      source.selectionRevision !== selected?.selectionRevision
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    if (source.availability !== "available") {
      if (source.passages.length) throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      continue;
    }
    const snapshot = grant.enrollment.task.proposal.sourceEvidence.find(
      (item) => item.sourceId === source.sourceId,
    );
    const { readAt: _readAt, ...content } = source;
    const { readAt: _snapshotReadAt, ...approved } = snapshot ?? {};
    if (managerPeerDigest(content) !== managerPeerDigest(approved))
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
}

function assertOutputs(
  grant: ManagerPeerGrant,
  payload: Extract<ManagerPeerPayload, { operation: "outputContent" }>,
  evidence: Extract<ManagerPeerEvidence, { kind: "outputs" }>,
): void {
  if (
    new Set(evidence.outputs.map((output) => output.deliverable.id)).size !==
    evidence.outputs.length
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  for (const output of evidence.outputs) {
    assertPlacement(grant, output.deliverable);
    if (!payload.deliverableIds.includes(output.deliverable.id))
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    if (output.deliverable.availability !== "available" && output.passages.length)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  }
}

function assertReviewMetadata(
  review: Extract<ManagerPeerEvidence, { kind: "review" }>["review"] | undefined,
): void {
  if (
    review?.status === "passed" &&
    (!review.evidenceDigest ||
      !review.turnId ||
      !review.itemId ||
      !review.reviewer ||
      !review.completedAt)
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}

export function assertManagerPeerEvidenceScope(
  grant: ManagerPeerGrant,
  payload: ManagerPeerPayload,
  evidence: ManagerPeerEvidence,
): void {
  const kinds = {
    discover: "discovery",
    selectedKnowledge: "knowledge",
    acceptSubgraph: "accepted",
    acceptReview: "accepted",
    resumeSubgraph: "accepted",
    resumeReview: "accepted",
    status: "status",
    outputContent: "outputs",
    outputBytes: "bytes",
    reviewEvidence: "review",
    cancel: "cancelled",
    issuerLease: "issuerLease",
    associateExecution: "associated",
    applyExecutionPlan: "executionPlan",
    retireDelegation: "retired",
  } as const;
  if (evidence.kind !== kinds[payload.operation])
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if ("taskId" in evidence && evidence.taskId !== grant.binding.targetTaskId)
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if (evidence.kind === "discovery") assertDiscovery(grant, evidence);
  if (evidence.kind === "knowledge" && payload.operation === "selectedKnowledge")
    assertKnowledge(grant, payload, evidence);
  if (evidence.kind === "status")
    for (const deliverable of evidence.deliverables) assertPlacement(grant, deliverable);
  if (evidence.kind === "outputs" && payload.operation === "outputContent")
    assertOutputs(grant, payload, evidence);
  if (evidence.kind === "bytes" && payload.operation === "outputBytes")
    assertByteEvidence(payload, evidence);
  if (
    evidence.kind === "review" &&
    payload.operation === "reviewEvidence" &&
    (evidence.review.attemptId !== payload.attemptId ||
      evidence.review.resultRevision !== payload.resultRevision)
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if ("review" in evidence) assertReviewMetadata(evidence.review);
  assertExecutionEvidence(payload, evidence);
}

function assertExecutionEvidence(payload: ManagerPeerPayload, evidence: ManagerPeerEvidence): void {
  if (
    "execution" in evidence &&
    (!payload.execution ||
      managerPeerDigest(evidence.execution) !== managerPeerDigest(payload.execution))
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if (
    evidence.kind === "retired" &&
    payload.operation === "retireDelegation" &&
    evidence.terminalDigest !== payload.terminalDigest
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}

function assertByteEvidence(
  payload: Extract<ManagerPeerPayload, { operation: "outputBytes" }>,
  evidence: Extract<ManagerPeerEvidence, { kind: "bytes" }>,
): void {
  const bytes = Buffer.from(evidence.bytesBase64, "base64");
  if (
    bytes.toString("base64") !== evidence.bytesBase64 ||
    evidence.deliverableId !== payload.deliverableId ||
    evidence.offset !== payload.offset ||
    bytes.length > payload.maxBytes ||
    evidence.offset + bytes.length > evidence.totalBytes
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  if (evidence.availability !== "available") {
    if (bytes.length || evidence.eof) throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    return;
  }
  if (
    evidence.eof !== (evidence.offset + bytes.length === evidence.totalBytes) ||
    (!bytes.length && !evidence.eof)
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}
