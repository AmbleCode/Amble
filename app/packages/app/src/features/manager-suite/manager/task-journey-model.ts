import type { ManagerTask } from "@getpaseo/protocol/manager";

type JourneyTone = "pending" | "current" | "done" | "attention" | "unknown";
type JourneyLabel = "manager.journey.approval" | "manager.journey.work" | "manager.review";
type JourneyStatus =
  | "manager.journey.approved"
  | "manager.journey.notStarted"
  | "manager.journey.unknown"
  | "manager.journey.workFinished"
  | `manager.state.${ManagerTask["state"]}`
  | `manager.reviewState.${NonNullable<ManagerTask["review"]>["status"]}`;
export interface ManagerJourneyStage {
  id: "approval" | "work" | "review";
  label: JourneyLabel;
  status: JourneyStatus;
  tone: JourneyTone;
}

/** A read-only summary of public task evidence, never an authorization or progress estimate. */
export function managerTaskJourney(task: ManagerTask): ManagerJourneyStage[] {
  const beforeWork = task.state === "proposed" || task.state === "awaiting_approval";
  // Canonical local proposals can end before approval. Missing proof on a
  // delegated/queued/result-bearing record is not evidence that it never ran.
  const neverStarted =
    !task.approved &&
    !task.delegated &&
    !task.queue &&
    !task.review &&
    task.deliverables.length === 0 &&
    ["cancelled", "failed", "needs_input"].includes(task.state);
  return [
    approvalStage(task, beforeWork, neverStarted),
    workStage(task, beforeWork || neverStarted),
    reviewStage(task, beforeWork || neverStarted),
  ];
}

function approvalStage(
  task: ManagerTask,
  beforeWork: boolean,
  neverStarted: boolean,
): ManagerJourneyStage {
  const approved =
    task.approved?.proposalRevision === task.proposal.revision &&
    task.approved.proposalDigest === task.proposal.digest;
  const approval: ManagerJourneyStage = {
    id: "approval",
    label: "manager.journey.approval",
    tone: "unknown",
    status: "manager.journey.unknown",
  };
  if (beforeWork) {
    approval.tone = task.state === "awaiting_approval" ? "attention" : "current";
    approval.status = `manager.state.${task.state}`;
  } else if (neverStarted) {
    approval.tone = task.state === "cancelled" ? "pending" : "attention";
    approval.status = `manager.state.${task.state}`;
  } else if (approved) {
    approval.tone = "done";
    approval.status = "manager.journey.approved";
  }
  return approval;
}

function workStage(task: ManagerTask, beforeWork: boolean): ManagerJourneyStage {
  const work: ManagerJourneyStage = {
    id: "work",
    label: "manager.journey.work",
    tone: beforeWork ? "pending" : "unknown",
    status: beforeWork ? "manager.journey.notStarted" : "manager.journey.unknown",
  };
  if (["queued", "working", "waiting_remote"].includes(task.state)) {
    work.tone = task.state === "waiting_remote" ? "attention" : "current";
    work.status = `manager.state.${task.state}`;
  } else if (["in_review", "ready", "complete"].includes(task.state)) {
    work.tone = "done";
    work.status = "manager.journey.workFinished";
  }
  return work;
}

const reviewTones = {
  passed: "done",
  working: "current",
  pending: "pending",
  needs_rework: "attention",
  stale: "attention",
  unavailable: "attention",
  failed: "attention",
} as const;

export function managerTaskReviewStatus(
  task: ManagerTask,
): NonNullable<ManagerTask["review"]>["status"] | null {
  if (!task.review) return null;
  return task.review.resultRevision === task.resultRevision ? task.review.status : "stale";
}
function reviewStage(task: ManagerTask, beforeWork: boolean): ManagerJourneyStage {
  const notStarted = beforeWork || ["queued", "working", "waiting_remote"].includes(task.state);
  const review: ManagerJourneyStage = {
    id: "review",
    label: "manager.review",
    tone: notStarted ? "pending" : "unknown",
    status: notStarted ? "manager.journey.notStarted" : "manager.journey.unknown",
  };
  const status = managerTaskReviewStatus(task);
  if (task.state === "in_review" && (status === null || status === "stale")) {
    review.tone = "current";
    review.status = "manager.state.in_review";
  } else if (status !== null) {
    // A previous result's review cannot certify the current result, including during repair.
    review.status = `manager.reviewState.${status}`;
    review.tone = reviewTones[status];
  }
  return review;
}
