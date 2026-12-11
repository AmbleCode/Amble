import type {
  ManagerDeliverable,
  ManagerPlacement,
  ManagerSourceEvidence,
  ManagerTask,
} from "@getpaseo/protocol/manager";
import type { ManagerReviewInspectionReceipt } from "./inspection.js";
import type { ManagerReviewExecutionContext } from "./execution-context.js";

export interface ManagerReviewAuthority {
  assertCurrent(): void;
  recheck(): Promise<void>;
  signal?: AbortSignal;
}
export interface ManagerReviewAgent {
  placement: ManagerPlacement;
  availability: string;
  /** Host-private native conversation identity. Never comes from a provider reply or wire label. */
  conversation?: { provider: string; nativeId: string };
}
export interface ManagerReviewQueueTask {
  id: string;
  agentId: string;
  phase: string;
  messageId?: string;
  objective: string;
}
export interface ManagerReviewRequest {
  taskId: string;
  proposalRevision: number;
  proposalDigest: string;
  resultRevision: number;
  attemptId: string;
  outputDigests: string[];
  sourceDigests: string[];
  inspectionDigest: string;
  requestDigest: string;
}
export interface ManagerCanonicalReviewEvidence {
  request: ManagerReviewRequest;
  /** Actual committed user-message identity associated with this queue attempt. */
  messageId: string;
  dispatch: {
    messageId: string;
    turnId: string;
    agentId: string;
    hostId: string;
    itemId: string;
    epoch: string;
    sequence: number;
    requestDigest: string;
    /** Actual committed user text digest, validated against the persisted queue witness by the owner. */
    textDigest: string;
    objectiveDigest: string;
  };
  reviewer: ManagerReviewAgent;
  turnId: string;
  itemId: string;
  epoch: string;
  sequence: number;
  terminal: { turnId: string; status: "completed" | "failed" | "cancelled" | "unknown" };
  /** Exact canonical assistant item, bounded by the owner; never a best-effort last reply. */
  text: string;
  completedAt: string;
}
export interface ManagerReviewInput {
  task: ManagerTask;
  reviewer: ManagerReviewAgent;
  producers: ManagerReviewAgent[];
  queueTask: ManagerReviewQueueTask;
  authority: ManagerReviewAuthority;
  signal?: AbortSignal;
  inspectionReceipt?: ManagerReviewInspectionReceipt;
}
export interface ManagerExecutionReviewInput extends ManagerReviewInput {
  executionContext: ManagerReviewExecutionContext;
}
export interface ManagerReviewPorts {
  /** Native owner derives this from the actual effective plan and all correlated producer terminals. */
  readExecutionContext?(
    task: ManagerTask,
    authority: ManagerReviewAuthority,
  ): Promise<ManagerReviewExecutionContext | undefined>;
  /** Required synchronous native plan/terminal association fence for execution-context review. */
  assertExecutionContextCurrent?(
    task: ManagerTask,
    context: ManagerReviewExecutionContext,
    authority: ManagerReviewAuthority,
  ): void;
  inspectAgent(
    placement: ManagerPlacement,
    authority: ManagerReviewAuthority,
  ): Promise<ManagerReviewAgent | undefined>;
  readDeliverable(
    deliverable: ManagerDeliverable,
    options: { maxBytes: number; authority: ManagerReviewAuthority; signal?: AbortSignal },
  ): Promise<{ bytes: Uint8Array; revision: string }>;
  revalidateSources(
    task: ManagerTask,
    authority: ManagerReviewAuthority,
  ): Promise<ManagerSourceEvidence[]>;
  readReviewEvidence(
    input: ManagerReviewInput,
  ): Promise<ManagerCanonicalReviewEvidence | undefined>;
  /**
   * Fences canonical/native identity and the final output/source snapshots. It reads the committed
   * reviewer timeline, so callers must await it and treat a rejection as refusing the verdict.
   */
  assertEvidenceCurrent(
    input: ManagerReviewInput,
    evidence: ManagerCanonicalReviewEvidence,
  ): Promise<void>;
  /** Final source/output snapshot fence before the actual decoded content can be queued. */
  assertInspectionCurrent(
    task: ManagerTask,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerReviewAuthority,
  ): void;
}
export class ManagerReviewError extends Error {
  readonly code = "MANAGER_REVIEW_REQUIRED";
  constructor(cause?: unknown) {
    super("MANAGER_REVIEW_REQUIRED", cause === undefined ? undefined : { cause });
    this.name = "ManagerReviewError";
  }
}
