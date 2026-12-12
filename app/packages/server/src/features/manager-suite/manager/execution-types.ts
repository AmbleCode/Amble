import type {
  ManagerDeliverable,
  ManagerIdentity,
  ManagerProposal,
  ManagerResourceSelection,
  ManagerReview,
  ManagerTask,
} from "@getpaseo/protocol/manager";
import type {
  TaskQueueService,
  QueuedTask,
  QueuedTaskBatch,
  QueuedTaskContract,
} from "../../../server/agent/multitask-team/index.js";
import type { ManagerAuthority, ManagerPlacementInspection } from "./service.js";
import type { ManagerExecutionWitness } from "./execution-store.js";
import type { ManagerExecutionFailureReceipt } from "./native-evidence/index.js";
import type {
  ManagerReviewInspectionReceipt,
  ManagerReviewExecutionContext,
} from "../manager-review/index.js";
import type { ManagerDelegatedPorts } from "./delegation.js";
import type { ManagerRemotePorts, ManagerRemoteInput } from "./remote-execution.js";
import type { ManagerAdaptationPorts } from "./adaptation.js";
import type { ManagerPeerTerminal } from "../manager-peer-execution/index.js";
import type { ManagerEffectiveExecution } from "./effective-execution.js";

/** A current host-issued reference, never a copied permission grant or credential. */
export interface ManagerDurablePrincipal {
  principalKey: string;
  principalId?: string;
  authorityKey: string;
  durable: true;
}

export interface ManagerStageInput {
  taskId: string;
  manager: ManagerIdentity;
  parentAgentId: string;
  specialistId: string;
  role: "producer" | "reviewer";
  title: string;
  hostId: string;
  projectId: string;
  workspaceId: string;
  resource: ManagerResourceSelection;
  reservationId: string;
  /** Await this association before any native initialization or first prompt. */
  onCreated(inspection: ManagerPlacementInspection): Promise<void>;
}

export interface ManagerExecutionPorts {
  queue: TaskQueueService;
  adaptation?: ManagerAdaptationPorts;
  delegated?: ManagerDelegatedPorts;
  remote?: ManagerRemotePorts;
  /** Source host's actual canonical/native/output dependency fence for a distributed local step. */
  dependencies?(
    input: {
      task: ManagerTask;
      stepIds: string[];
      dependencies: ManagerRemoteInput["dependencies"];
    },
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  executionDependencies?(
    input: {
      task: ManagerTask;
      execution: ManagerEffectiveExecution["execution"];
      plan?: ManagerEffectiveExecution["plan"];
      stepIds: string[];
      producerTerminals: ManagerPeerTerminal[];
    },
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  authorizeData(input: {
    manager: ManagerIdentity;
    proposal: ManagerProposal;
    task?: ManagerTask;
    authority: ManagerAuthority;
    purpose: "propose" | "approve" | "execute" | "deliver";
  }): Promise<void>;
  /** Re-read the current durable principal; a disconnected session grants nothing here. */
  restoreAuthority(
    principal: ManagerDurablePrincipal,
    manager: ManagerIdentity,
    proposal: ManagerProposal,
  ): Promise<ManagerAuthority>;
  stageSpecialist(
    input: ManagerStageInput,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection>;
  interrupt(
    input: { taskId: string; agentId: string; clientMessageId: string },
    authority: ManagerAuthority,
  ): Promise<void>;
  inspectResult(
    task: ManagerTask,
    producers: ManagerPlacementInspection[],
    authority: ManagerAuthority,
  ): Promise<ManagerDeliverable[]>;
  /** Final native byte/source fence for read-only abstention, independent of any outcome turn. */
  assertInspectionCurrent?(
    task: ManagerTask,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerAuthority,
  ): void;
  prepareReviewObjective?(
    task: ManagerTask,
    attemptId: string,
    authority: ManagerAuthority,
  ): Promise<{ objective: string; inspectionReceipt: ManagerReviewInspectionReceipt }>;
  /** Explicit effective-plan/status review; legacy ports cannot silently ignore its task-only context. */
  prepareExecutionReviewObjective?(
    task: ManagerTask,
    attemptId: string,
    authority: ManagerAuthority,
    context: ManagerReviewExecutionContext,
  ): Promise<{ objective: string; inspectionReceipt: ManagerReviewInspectionReceipt }>;
  qualifyExecutionReview?(input: {
    task: ManagerTask;
    reviewer: ManagerPlacementInspection;
    producers: ManagerPlacementInspection[];
    queueTask: QueuedTask;
    authority: ManagerAuthority;
    executionContext: ManagerReviewExecutionContext;
  }): Promise<ManagerReview>;
  qualifyReview(input: {
    task: ManagerTask;
    reviewer: ManagerPlacementInspection;
    producers: ManagerPlacementInspection[];
    queueTask: QueuedTask;
    authority: ManagerAuthority;
  }): Promise<ManagerReview>;
  verifyOutcome(
    task: ManagerTask,
    deliverables: ManagerDeliverable[],
    review: ManagerReview,
    authority: ManagerAuthority,
  ): Promise<void>;
  /**
   * Final canonical/output/source/native fence after every awaited read. It reads the committed
   * reviewer timeline, so callers must await it and treat a rejection as refusing completion.
   */
  assertOutcomeCurrent(
    task: ManagerTask,
    deliverables: ManagerDeliverable[],
    review: ManagerReview,
    authority: ManagerAuthority,
  ): Promise<void>;
  getActualLimits?(
    proposal: ManagerProposal,
    authority: ManagerAuthority,
  ): Promise<{ reportedCost: boolean }>;
  readReportedCost?(
    task: ManagerTask,
    authority: ManagerAuthority,
  ): Promise<{ usable: boolean; reportedCostUsd: number }>;
}

export interface ManagerQueueAdmission {
  key: string;
  /** Host-restored approval issuer; never inferred from mutable wire or agent labels. */
  actor: { kind: "local-owner" } | { kind: "principal"; principalId: string };
  taskId: string;
  hostId: string;
  maxConcurrentWorkers: number | null;
  assertCurrent(): void;
  admitsWorker(
    agentId: string,
    workspaceId: string | undefined,
    provider: string,
    model: string | null | undefined,
    modeId?: string | null,
    thinkingOptionId?: string | null,
  ): boolean;
}

export interface ManagerQueueHooks {
  authorize(
    parentId: string,
    tasks: QueuedTaskContract[],
    assertCurrent: () => void,
  ): Promise<ManagerQueueAdmission | null>;
  onTransition(batch: QueuedTaskBatch): void;
  recordExecution?(witness: ManagerExecutionWitness): Promise<void>;
  /** Await before the existing Queue commits its native dispatch failure. Cancellation/unknown events cannot qualify. */
  recordFailure?(receipt: ManagerExecutionFailureReceipt): Promise<void>;
  /** Capture/persist current task-only dependency context before Queue assigns a native dispatch message. */
  prepareDispatchContext?(
    input: { parentId: string; requestId: string; queueTaskId: string },
    assertCurrent: () => void,
  ): Promise<{ text: string; digest: string; assertCurrent(): void }>;
  /** Actual native handle after the existing loader initializes, before the first worker prompt. */
  associateInitialized?(input: {
    parentId: string;
    requestId: string;
    queueTaskId: string;
    agentId: string;
    conversation: { provider: string; nativeId: string };
  }): Promise<void>;
  executionStarted?(input: ManagerRunningExecution): void;
  executionFinished?(agentId: string, messageId: string): void;
}

export interface ManagerFailedProducerReceipt {
  stepId: string;
  inspection: ManagerPlacementInspection;
  receipt: ManagerExecutionFailureReceipt;
}

export interface ManagerRunningExecution {
  parentId: string;
  requestId: string;
  queueTaskId: string;
  agentId: string;
  messageId: string;
  turnId: string;
  /** Captured by the actual queue/native turn owner, synchronously fences that exact running turn. */
  assertCurrent(): void;
}

export function isManagerQueueGraph(tasks: readonly Pick<QueuedTaskContract, "id">[]): boolean {
  return tasks.some((task) => task.id.startsWith("manager:"));
}
