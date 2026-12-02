import type { QueuedTaskBatch } from "../../../server/agent/multitask-team/index.js";
import type { ManagerPlacementInspection } from "./service.js";
import type { StoredManagerTask } from "./store.js";
import type { ManagerExecutionRecord } from "./execution-store.js";
import type { ManagerRemoteRecord } from "./remote-execution.js";
import type { ManagerReviewInspectionReceipt } from "../manager-review/index.js";
import type { ManagerPeerTerminal } from "../manager-peer-execution/index.js";
import {
  ManagerExecutionWitnessSchema,
  type ManagerExecutionWitness,
} from "./native-evidence/index.js";
import { managerDigest } from "./digest.js";
import { managerEffectiveExecution } from "./effective-execution.js";
import { ManagerError } from "./errors.js";
import { createHash } from "node:crypto";

export interface NegativeReviewOwner {
  kind: "local" | "remote";
  record: ManagerExecutionRecord | ManagerRemoteRecord;
  receipt: ManagerReviewInspectionReceipt;
  objective: string;
  reviewer: ManagerPlacementInspection;
  witness: ManagerExecutionWitness;
  batch?: QueuedTaskBatch;
}

/** Only existing host-owned negative evidence may reserve this progress boundary. */
export interface ReservedNegativeReview {
  readonly stored: StoredManagerTask;
  readonly owner: NegativeReviewOwner;
  readonly producers: ManagerPeerTerminal[];
  readonly storedDigest: string;
  readonly ownerDigest: string;
  readonly producerDigest: string;
}

export type ReviewProgress = "observed" | "deferred-old-negative";

function freezeCapturedEvidence(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const field of Object.values(value)) freezeCapturedEvidence(field);
  Object.freeze(value);
}

export function negativeReviewOwnerDigest(owner: NegativeReviewOwner): string {
  let record: unknown = owner.record;
  if (owner.kind === "remote") {
    const remote = owner.record as ManagerRemoteRecord;
    const snapshot = remote.snapshot;
    if (snapshot) {
      // Observed target progress/remaining time is not native or file evidence.
      const { taskRevision: _revision, runningDeadline: _deadline, ...evidence } = snapshot;
      record = { ...remote, snapshot: evidence };
    }
  }
  return managerDigest({ ...owner, record });
}

export function captureReservedNegativeReview(
  stored: StoredManagerTask,
  owner: NegativeReviewOwner,
  producers: ManagerPeerTerminal[],
): ReservedNegativeReview {
  const review = stored.task.review;
  const record = owner.record;
  const witness = ManagerExecutionWitnessSchema.parse(owner.witness);
  const execution = managerEffectiveExecution(stored).execution;
  if (
    !review ||
    managerDigest([
      stored.task.state,
      review.status,
      record.role,
      record.phase,
      record.taskId,
      record.managerId,
      record.principal,
      record.proposalRevision,
      record.proposalDigest,
      record.resultRevision,
      record.execution ?? (execution.generation === 0 ? execution : undefined),
      witness.queueTaskId,
      witness.turnId,
      witness.assistant.itemId,
      witness.agentId,
      witness.hostId,
      witness.parentId,
      witness.requestId,
      witness.conversation,
      witness.objectiveDigest,
      owner.receipt.taskId,
      owner.receipt.attemptId,
      owner.receipt.proposalRevision,
      owner.receipt.proposalDigest,
      owner.receipt.resultRevision,
      review.resultRevision,
      review.outputDigests,
    ]) !==
      managerDigest([
        "needs_input",
        "needs_rework",
        "reviewer",
        "published",
        stored.task.id,
        stored.task.managerId,
        stored.durablePrincipal,
        stored.task.proposal.revision,
        stored.task.proposal.digest,
        stored.task.resultRevision,
        execution,
        review.attemptId,
        review.turnId,
        review.itemId,
        owner.reviewer.placement.agentId,
        owner.reviewer.placement.hostId,
        owner.reviewer.placement.parentAgentId,
        record.requestId,
        owner.reviewer.conversation,
        createHash("sha256").update(owner.objective).digest("hex"),
        stored.task.id,
        review.attemptId,
        record.proposalRevision,
        record.proposalDigest,
        stored.task.resultRevision,
        stored.task.resultRevision,
        stored.task.deliverables.map((output) => output.digest),
      ])
  )
    throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  const capture = structuredClone({ stored, owner, producers });
  freezeCapturedEvidence(capture);
  return Object.freeze({
    ...capture,
    storedDigest: managerDigest(capture.stored),
    ownerDigest: negativeReviewOwnerDigest(capture.owner),
    producerDigest: managerDigest(capture.producers),
  });
}
