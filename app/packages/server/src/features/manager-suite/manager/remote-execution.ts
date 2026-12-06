import { z } from "zod";
import {
  ManagerDeliverableSchema,
  ManagerPlacementSchema,
  ManagerTaskStateSchema,
  ManagerReviewSchema,
  type ManagerIdentity,
  type ManagerTask,
} from "@getpaseo/protocol/manager";
import { ManagerPeerBindingSchema } from "@getpaseo/protocol/manager-peer";
import {
  ManagerPeerTaskAssociationSchema,
  MANAGER_PEER_PRIVATE_EVIDENCE_BYTES,
} from "@getpaseo/protocol/manager-peer-evidence";
import { ManagerExecutionWitnessSchema } from "./native-evidence/index.js";
import {
  ManagerPeerExecutionRefSchema,
  type ManagerPeerExecutionRef,
} from "@getpaseo/protocol/manager-peer-execution-ref";
import { ManagerExecutionPlanSchema, type ManagerExecutionPlan } from "./execution-plan/index.js";
import {
  ManagerPeerTerminalSchema,
  ManagerPeerExecutionDispatchSchema,
  ManagerPeerExecutionPlanSchema,
  ManagerPeerExecutionReviewDispatchSchema,
  type ManagerPeerTerminal,
  type ManagerPeerExecutionDispatch,
  type ManagerPeerExecutionPlanPacket,
  type ManagerPeerExecutionReviewDispatch,
} from "../manager-peer-execution/index.js";
import { managerEffectiveExecution } from "./effective-execution.js";
import { managerPeerExecutionPacketDigest } from "../manager-peer-execution/index.js";
import { managerPeerTaskWorkDigest } from "../manager-peer-evidence/index.js";
import { ManagerDurablePrincipalSchema } from "./principal.js";
import {
  ManagerReviewInspectionReceiptSchema,
  createManagerReviewPrompt,
  type ManagerReviewInspectionReceipt,
} from "../manager-review/index.js";
import {
  ManagerPeerReviewDispatchSchema,
  managerPeerReviewDispatchDigest,
  type ManagerPeerReviewDispatch,
} from "../manager-peer-evidence/index.js";
import type { ManagerAuthority, ManagerPlacementInspection } from "./service.js";
import type { ManagerDurablePrincipal } from "./execution-types.js";
import type { ManagerDatabase } from "./database.js";
import type { StoredManagerTask } from "./store.js";
import type { ManagerAdaptationAdmission } from "./adaptation-admission.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const Inspection = z
  .object({
    placement: ManagerPlacementSchema,
    availability: z.literal("available"),
    conversation: z.object({ provider: Id, nativeId: Id }).strict().optional(),
  })
  .strict();
export const ManagerRemoteSnapshotSchema = z
  .object({
    binding: ManagerPeerBindingSchema,
    association: ManagerPeerTaskAssociationSchema,
    taskRevision: z.number().int().nonnegative(),
    resultRevision: z.number().int().nonnegative(),
    execution: ManagerPeerExecutionRefSchema.optional(),
    runningDeadline: z.number().finite().optional(),
    steps: z
      .array(
        z
          .object({
            stepId: Id,
            state: ManagerTaskStateSchema,
            queueTaskId: Id.optional(),
            messageId: Id.optional(),
            inspection: Inspection.optional(),
            witness: ManagerExecutionWitnessSchema.optional(),
            terminal: z.lazy(() => ManagerPeerTerminalSchema).optional(),
          })
          .strict(),
      )
      .max(100),
    deliverables: z.array(ManagerDeliverableSchema).max(100),
    review: ManagerReviewSchema.optional(),
    reviewer: Inspection.optional(),
    reviewerWitness: ManagerExecutionWitnessSchema.optional(),
    resumableStepIds: z
      .array(Id)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    resumableReviewAttemptId: Id.optional(),
  })
  .strict();
export type ManagerRemoteSnapshot = z.infer<typeof ManagerRemoteSnapshotSchema>;
/** Native observation ownership stays at its original generation during a metadata CAS. */
export interface ManagerAdaptationObservationGuard {
  assertCurrent(): void;
  assertAppliedCurrent(successor: ManagerTask): void;
}
export interface ManagerCurrentRemoteSnapshot {
  snapshot: ManagerRemoteSnapshot;
  assertCurrent(): void;
  /**
   * Identity and lease only, without the capture's freshness age. Callers may use it only
   * for a terminal that already finished (completed/failed), whose bytes cannot change.
   * Absent means the same as `assertCurrent`.
   */
  assertTerminalCurrent?(): void;
  captureAdaptation?(
    input: { task: ManagerTask; plan: ManagerExecutionPlan },
    authority: ManagerAuthority,
    admission: ManagerAdaptationAdmission,
  ): ManagerAdaptationObservationGuard;
}
export interface ManagerRemoteInput {
  task: ManagerTask;
  manager: ManagerIdentity;
  principal: ManagerDurablePrincipal;
  hostId: string;
  projectId: string;
  workspaceId: string;
  stepIds: string[];
  requestId: string;
  recordId?: string;
  execution?: ManagerPeerExecutionRef;
  plan?: ManagerExecutionPlan;
  producerTerminals?: ManagerPeerTerminal[];
  /** Actual correlated native receipts for every dependency; the peer adapter revalidates them. */
  dependencies: {
    stepId: string;
    inspection: ManagerPlacementInspection;
    witness: z.infer<typeof ManagerExecutionWitnessSchema>;
  }[];
}
export interface ManagerRemotePorts {
  associate?(
    input: ManagerRemoteInput,
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  startExecution?(
    input: ManagerRemoteInput & { packet: ManagerPeerExecutionDispatch },
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  applyExecutionPlan?(
    input: ManagerRemoteInput & { packet: ManagerPeerExecutionPlanPacket },
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  resumeExecution?(
    input: ManagerRemoteResumeInput & {
      packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch;
    },
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  startExecutionReview?(
    input: ManagerRemoteInput & { packet: ManagerPeerExecutionReviewDispatch },
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  qualifyExecutionReview?(
    input: ManagerRemoteInput,
    snapshot: ManagerRemoteSnapshot,
    authority: ManagerAuthority,
  ): Promise<z.infer<typeof ManagerReviewSchema>>;
  /** Availability/enrollment only, before any effect reservation is marked dispatching. A missing grant can be retried safely on link arrival. */
  prepare?(input: ManagerRemoteInput, authority: ManagerAuthority): Promise<void>;
  start(
    input: ManagerRemoteInput,
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  /** Read-only reconciliation of this exact reserved operation; undefined is uncertain, never permission to resend. */
  read(
    input: ManagerRemoteInput,
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot | undefined>;
  cancel(input: ManagerRemoteInput, authority: ManagerAuthority): Promise<void>;
  /** Explicit current-proof continuation of certified cancelled waiting rows; never called to inspect unknown native acceptance. */
  resume?(
    input: ManagerRemoteResumeInput,
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  subscribe(listener: (event: { taskId: string; proposalRevision: number }) => void): () => void;
  startReview?(
    input: ManagerRemoteInput & {
      attemptId: string;
      inspectionReceipt: ManagerReviewInspectionReceipt;
      objective: string;
    },
    authority: ManagerAuthority,
  ): Promise<ManagerCurrentRemoteSnapshot>;
  /** Qualification uses actual source-global packet/content/native proofs, not a target subgraph verdict. */
  qualifyReview?(
    input: ManagerRemoteInput,
    snapshot: ManagerRemoteSnapshot,
    authority: ManagerAuthority,
  ): Promise<z.infer<typeof ManagerReviewSchema>>;
}

export type ManagerRemoteResumeInput = ManagerRemoteInput &
  (
    | { role: "producer" }
    | {
        role: "reviewer";
        attemptId: string;
        inspectionReceipt: ManagerReviewInspectionReceipt;
        objective: string;
      }
  );

const RecordSchema = z
  .object({
    version: z.literal(1),
    id: Digest,
    taskId: Id,
    managerId: Id,
    principal: ManagerDurablePrincipalSchema,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    stepIds: z.array(Id).max(100),
    requestId: Id,
    role: z.enum(["producer", "reviewer"]),
    resultRevision: z.number().int().nonnegative(),
    execution: ManagerPeerExecutionRefSchema.optional(),
    plan: ManagerExecutionPlanSchema.optional(),
    phase: z.enum(["reserved", "dispatching", "published", "uncertain", "cancelled"]),
    snapshot: ManagerRemoteSnapshotSchema.optional(),
    inspectionReceipt: ManagerReviewInspectionReceiptSchema.optional(),
    objective: z.string().max(200000).optional(),
    reviewDispatch: z.lazy(() => ManagerPeerReviewDispatchSchema).optional(),
    executionDispatch: z.lazy(() => ManagerPeerExecutionDispatchSchema).optional(),
    executionReviewDispatch: z.lazy(() => ManagerPeerExecutionReviewDispatchSchema).optional(),
    executionPlanDispatch: z.lazy(() => ManagerPeerExecutionPlanSchema).optional(),
    planOnly: z.literal(true).optional(),
    associationRequestId: Id.optional(),
  })
  .strict();
export type ManagerRemoteRecord = z.infer<typeof RecordSchema>;
export type ManagerRemoteReservation = Omit<
  ManagerRemoteRecord,
  | "version"
  | "id"
  | "phase"
  | "snapshot"
  | "reviewDispatch"
  | "executionDispatch"
  | "executionReviewDispatch"
  | "executionPlanDispatch"
  | "associationRequestId"
>;

/** Private remote side-effect journal; target Queue remains the only native scheduler. */
export class ManagerRemoteExecutionStore {
  constructor(
    private readonly database: ManagerDatabase,
    private readonly task: (id: string, principalKey: string) => StoredManagerTask | null,
  ) {}
  private save(record: ManagerRemoteRecord): void {
    const value = RecordSchema.parse(record);
    this.database
      .prepare(
        "INSERT INTO manager_records(kind,id,body) VALUES('remote-execution',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body",
      )
      .run(value.id, JSON.stringify(value));
  }
  get(id: string): ManagerRemoteRecord | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='remote-execution' AND id=?")
      .get(id);
    if (!row) return null;
    try {
      const value = RecordSchema.parse(JSON.parse(String(row.body)));
      if (value.id !== id) throw new Error();
      if (value.reviewDispatch) this.assertReviewPacket(value, value.reviewDispatch);
      return value;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }
  list(taskId?: string): ManagerRemoteRecord[] {
    return this.database
      .prepare("SELECT id FROM manager_records WHERE kind='remote-execution'")
      .all()
      .map((row) => this.get(String(row.id))!)
      .filter((row) => !taskId || row.taskId === taskId);
  }
  reserve(input: ManagerRemoteReservation): ManagerRemoteRecord {
    return this.database.transaction(() => {
      const id = managerDigest([
        input.taskId,
        input.proposalRevision,
        input.role,
        input.role === "reviewer" ? input.resultRevision : 0,
        input.hostId,
        input.projectId,
        input.workspaceId,
        input.stepIds,
        ...(input.execution?.generation ? [input.execution] : []),
      ]);
      const previous = this.get(id);
      if (previous) {
        const {
          version: _version,
          id: _id,
          phase: _phase,
          snapshot: _snapshot,
          reviewDispatch: _dispatch,
          executionDispatch: _executionDispatch,
          executionReviewDispatch: _executionReviewDispatch,
          executionPlanDispatch: _executionPlanDispatch,
          associationRequestId: _associationRequest,
          ...original
        } = previous;
        const comparable = { ...input };
        if (!original.execution && comparable.execution?.generation === 0)
          delete comparable.execution;
        if (managerDigest(original) !== managerDigest(comparable))
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        return previous;
      }
      const record = RecordSchema.parse({ ...input, id, version: 1, phase: "reserved" });
      this.save(record);
      return record;
    });
  }

  private requireCurrentExecutionRecord(id: string, principalKey: string) {
    const record = this.get(id);
    if (!record || record.principal.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const task = this.task(record.taskId, principalKey);
    if (
      !task ||
      !task.durablePrincipal ||
      managerDigest(task.durablePrincipal) !== managerDigest(record.principal)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const effective = managerEffectiveExecution(task);
    if (
      record.proposalRevision !== task.task.proposal.revision ||
      record.proposalDigest !== task.task.proposal.digest ||
      (record.execution &&
        managerDigest(record.execution) !== managerDigest(effective.execution)) ||
      (!record.execution && effective.execution.generation !== 0)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return { record, task, effective };
  }

  reserveAssociation(id: string, requestId: string, principalKey: string): void {
    this.database.transaction(() => {
      const { record } = this.requireCurrentExecutionRecord(id, principalKey);
      if (record.associationRequestId && record.associationRequestId !== requestId)
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      this.save({ ...record, associationRequestId: requestId });
    });
  }

  prepareExecutionDispatch(
    id: string,
    packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch,
    principalKey: string,
  ) {
    return this.database.transaction(() => {
      const parsed =
        packet.kind === "execution-dispatch"
          ? ManagerPeerExecutionDispatchSchema.parse(packet)
          : ManagerPeerExecutionReviewDispatchSchema.parse(packet);
      if (Buffer.byteLength(JSON.stringify(parsed), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES)
        throw new ManagerError("MANAGER_RESULT_STALE");
      const { record, task, effective } = this.requireCurrentExecutionRecord(id, principalKey);
      this.assertExecutionPacketIdentity(record, task, effective, parsed);
      this.assertExecutionPacketRole(record, task, parsed);
      const previous =
        parsed.kind === "execution-dispatch"
          ? record.executionDispatch
          : record.executionReviewDispatch;
      if (previous && managerDigest(previous) !== managerDigest(parsed))
        throw new ManagerError("MANAGER_RESULT_STALE");
      if (!previous && record.phase !== "reserved" && record.phase !== "dispatching")
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      this.save(
        parsed.kind === "execution-dispatch"
          ? { ...record, executionDispatch: parsed }
          : { ...record, executionReviewDispatch: parsed },
      );
      return parsed;
    });
  }

  private assertExecutionPacketIdentity(
    record: ManagerRemoteRecord,
    task: StoredManagerTask,
    effective: ReturnType<typeof managerEffectiveExecution>,
    packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch,
  ) {
    if (
      packet.packetDigest !== managerPeerExecutionPacketDigest(packet) ||
      managerPeerTaskWorkDigest(packet.sourceTask) !== managerPeerTaskWorkDigest(task.task) ||
      managerDigest(packet.execution) !== managerDigest(effective.execution) ||
      managerDigest(packet.plan) !== managerDigest(effective.plan) ||
      managerDigest([
        packet.sourceTask.id,
        packet.sourceTask.managerId,
        packet.sourceTask.proposal.digest,
        packet.binding.targetHostId,
        packet.binding.targetProjectId,
        packet.binding.targetWorkspaceId,
        packet.association.sourceTaskId,
        packet.association.coreTaskId,
      ]) !==
        managerDigest([
          record.taskId,
          record.managerId,
          record.proposalDigest,
          record.hostId,
          record.projectId,
          record.workspaceId,
          record.taskId,
          packet.binding.targetTaskId,
        ])
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  }

  private assertExecutionPacketRole(
    record: ManagerRemoteRecord,
    task: StoredManagerTask,
    packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch,
  ) {
    if (packet.kind === "execution-dispatch") {
      if (
        record.role !== "producer" ||
        managerDigest(packet.stepIds) !== managerDigest(record.stepIds)
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      return;
    }
    if (
      record.role !== "reviewer" ||
      packet.attemptId !== record.requestId ||
      packet.sourceTask.resultRevision !== record.resultRevision ||
      managerDigest(packet.inspection) !== managerDigest(record.inspectionReceipt) ||
      packet.objective !== record.objective ||
      managerDigest(packet.sourceTask.deliverables) !== managerDigest(task.task.deliverables)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  }

  readExecutionDispatch(id: string, principalKey: string) {
    const { record, task, effective } = this.requireCurrentExecutionRecord(id, principalKey);
    if (record.role === "producer") return record.executionDispatch ?? null;
    const packet = record.executionReviewDispatch;
    if (packet) {
      this.assertExecutionPacketIdentity(record, task, effective, packet);
      this.assertExecutionPacketRole(record, task, packet);
    }
    return packet ?? null;
  }

  prepareExecutionPlan(id: string, packet: ManagerPeerExecutionPlanPacket, principalKey: string) {
    return this.database.transaction(() => {
      const parsed = ManagerPeerExecutionPlanSchema.parse(packet);
      const { record, task, effective } = this.requireCurrentExecutionRecord(id, principalKey);
      if (
        Buffer.byteLength(JSON.stringify(parsed), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES ||
        parsed.packetDigest !== managerPeerExecutionPacketDigest(parsed) ||
        managerPeerTaskWorkDigest(parsed.sourceTask) !== managerPeerTaskWorkDigest(task.task) ||
        managerDigest(parsed.execution) !== managerDigest(effective.execution) ||
        managerDigest(parsed.plan) !== managerDigest(effective.plan) ||
        parsed.binding.targetHostId !== record.hostId ||
        parsed.binding.targetProjectId !== record.projectId ||
        parsed.binding.targetWorkspaceId !== record.workspaceId ||
        parsed.association.coreTaskId !== parsed.binding.targetTaskId ||
        parsed.association.sourceTaskId !== record.taskId ||
        parsed.sourceTask.id !== record.taskId ||
        parsed.sourceTask.managerId !== record.managerId ||
        (record.executionPlanDispatch &&
          managerDigest(record.executionPlanDispatch) !== managerDigest(parsed))
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      if (!record.executionPlanDispatch && record.phase !== "reserved")
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      this.save({ ...record, executionPlanDispatch: parsed });
      return parsed;
    });
  }

  readExecutionPlan(id: string, principalKey: string) {
    return (
      this.requireCurrentExecutionRecord(id, principalKey).record.executionPlanDispatch ?? null
    );
  }

  reserveExecutionOperation(
    id: string,
    input: {
      operation:
        | "acceptSubgraph"
        | "resumeSubgraph"
        | "acceptReview"
        | "resumeReview"
        | "applyExecutionPlan";
      requestId: string;
      packetDigest: string;
    },
    principalKey: string,
  ): void {
    this.database.transaction(() => {
      const { record, effective } = this.requireCurrentExecutionRecord(id, principalKey);
      let packet:
        | ManagerPeerExecutionDispatch
        | ManagerPeerExecutionReviewDispatch
        | ManagerPeerExecutionPlanPacket
        | undefined;
      if (input.operation === "applyExecutionPlan") packet = record.executionPlanDispatch;
      else if (record.role === "producer") packet = record.executionDispatch;
      else packet = record.executionReviewDispatch;
      if (
        !packet ||
        packet.packetDigest !== input.packetDigest ||
        ((input.operation === "acceptSubgraph" || input.operation === "resumeSubgraph") &&
          record.role !== "producer") ||
        ((input.operation === "acceptReview" || input.operation === "resumeReview") &&
          record.role !== "reviewer")
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
      const value = {
        version: 1,
        recordId: id,
        principalKey,
        execution: effective.execution,
        ...input,
      };
      const key = managerDigest([id, input.requestId]);
      const previous = this.database
        .prepare("SELECT body FROM manager_records WHERE kind='remote-operation' AND id=?")
        .get(key);
      if (previous && managerDigest(JSON.parse(String(previous.body))) !== managerDigest(value))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (!previous)
        this.database
          .prepare("INSERT INTO manager_records(kind,id,body) VALUES('remote-operation',?,?)")
          .run(key, JSON.stringify(value));
    });
  }

  getExecutionOperation(id: string, requestId: string, principalKey: string) {
    this.requireCurrentExecutionRecord(id, principalKey);
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='remote-operation' AND id=?")
      .get(managerDigest([id, requestId]));
    if (!row) return null;
    const schema = z
      .object({
        version: z.literal(1),
        recordId: Digest,
        principalKey: Id,
        execution: ManagerPeerExecutionRefSchema,
        operation: z.enum([
          "acceptSubgraph",
          "resumeSubgraph",
          "acceptReview",
          "resumeReview",
          "applyExecutionPlan",
        ]),
        requestId: Id,
        packetDigest: Digest,
      })
      .strict();
    try {
      const value = schema.parse(JSON.parse(String(row.body)));
      if (
        value.recordId !== id ||
        value.requestId !== requestId ||
        value.principalKey !== principalKey
      )
        throw new Error();
      return value;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  private assertReviewPacket(record: ManagerRemoteRecord, packet: ManagerPeerReviewDispatch): void {
    if (Buffer.byteLength(JSON.stringify(packet), "utf8") > MANAGER_PEER_PRIVATE_EVIDENCE_BYTES)
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (
      record.role !== "reviewer" ||
      packet.packetDigest !== managerPeerReviewDispatchDigest(packet) ||
      packet.attemptId !== record.requestId ||
      packet.sourceTask.resultRevision !== record.resultRevision ||
      managerDigest(packet.inspection) !== managerDigest(record.inspectionReceipt) ||
      packet.objective !== record.objective ||
      createManagerReviewPrompt(packet.sourceTask, packet.attemptId, packet.inspection) !==
        record.objective
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (
      managerDigest([
        packet.sourceTask.id,
        packet.sourceTask.managerId,
        packet.sourceTask.proposal.revision,
        packet.sourceTask.proposal.digest,
        packet.binding.sourceTaskId,
        packet.binding.sourceManagerId,
        packet.binding.targetHostId,
        packet.binding.targetProjectId,
        packet.binding.targetWorkspaceId,
        packet.binding.proposalRevision,
        packet.binding.proposalDigest,
      ]) !==
      managerDigest([
        record.taskId,
        record.managerId,
        record.proposalRevision,
        record.proposalDigest,
        record.taskId,
        record.managerId,
        record.hostId,
        record.projectId,
        record.workspaceId,
        record.proposalRevision,
        record.proposalDigest,
      ])
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    if (
      managerDigest([
        packet.association.aliasTargetTaskId,
        packet.association.coreTaskId,
        packet.association.sourceTaskId,
        packet.association.sourceEnvelopeDigest,
        packet.association.sourceProposalRevision,
        packet.association.sourceProposalDigest,
      ]) !==
      managerDigest([
        packet.binding.targetTaskId,
        packet.binding.targetTaskId,
        record.taskId,
        packet.binding.envelopeDigest,
        record.proposalRevision,
        record.proposalDigest,
      ])
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  private requireReviewRecord(id: string, principalKey: string): ManagerRemoteRecord {
    const record = this.get(id);
    if (!record || record.principal.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (record.role !== "reviewer") throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    return record;
  }

  /** First immutable packet is committed before native send; progress never reseals its original task snapshot. */
  prepareReviewDispatch(
    id: string,
    value: ManagerPeerReviewDispatch,
    principalKey: string,
  ): ManagerPeerReviewDispatch {
    return this.database.transaction(() => {
      const record = this.requireReviewRecord(id, principalKey);
      const packet = ManagerPeerReviewDispatchSchema.parse(value);
      this.assertReviewPacket(record, packet);
      const stored = this.task(record.taskId, principalKey);
      if (
        !stored?.approvedEnvelope ||
        !stored.task.approved ||
        managerDigest(stored.durablePrincipal) !== managerDigest(record.principal) ||
        managerDigest(stored.approvedEnvelope) !== managerDigest(packet.sourceTask.proposal)
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
      const work = (task: ManagerTask) => [
        task.id,
        task.managerId,
        task.request,
        task.outcome,
        task.proposal,
        task.approved,
        task.deliverables,
        task.resultRevision,
        task.executionGeneration,
      ];
      if (managerDigest(work(stored.task)) !== managerDigest(work(packet.sourceTask)))
        throw new ManagerError("MANAGER_RESULT_STALE");
      if (record.reviewDispatch) {
        if (managerDigest(record.reviewDispatch) !== managerDigest(packet))
          throw new ManagerError("MANAGER_RESULT_STALE");
        return record.reviewDispatch;
      }
      if (!["reserved", "dispatching"].includes(record.phase))
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      this.save({ ...record, reviewDispatch: packet });
      return packet;
    });
  }

  /** Metadata only. A missing legacy original cannot be reconstructed as permission to resume. */
  readReviewDispatch(id: string, principalKey: string): ManagerPeerReviewDispatch | null {
    return this.requireReviewRecord(id, principalKey).reviewDispatch ?? null;
  }
  mark(id: string, phase: ManagerRemoteRecord["phase"]): void {
    this.database.transaction(() => {
      const record = this.get(id);
      if (!record) throw new ManagerError("MANAGER_INVALID_REQUEST");
      this.save({ ...record, phase });
    });
  }
  beginDispatch(id: string): boolean {
    return this.database.transaction(() => {
      const record = this.get(id);
      if (!record) throw new ManagerError("MANAGER_INVALID_REQUEST");
      if (record.phase !== "reserved") return false;
      this.save({ ...record, phase: "dispatching" });
      return true;
    });
  }
  observe(id: string, input: ManagerRemoteSnapshot): ManagerRemoteRecord {
    return this.database.transaction(() => {
      const record = this.get(id);
      const snapshot = ManagerRemoteSnapshotSchema.parse(input);
      if (!record || record.phase === "cancelled") throw new ManagerError("MANAGER_RESULT_STALE");
      const binding = snapshot.binding;
      const association = snapshot.association;
      if (
        managerDigest([
          binding.sourceTaskId,
          binding.sourceManagerId,
          binding.targetHostId,
          binding.targetProjectId,
          binding.targetWorkspaceId,
          binding.proposalRevision,
          binding.proposalDigest,
        ]) !==
          managerDigest([
            record.taskId,
            record.managerId,
            record.hostId,
            record.projectId,
            record.workspaceId,
            record.proposalRevision,
            record.proposalDigest,
          ]) ||
        managerDigest([
          association.aliasTargetTaskId,
          association.coreTaskId,
          association.sourceTaskId,
          association.sourceEnvelopeDigest,
          association.sourceProposalRevision,
          association.sourceProposalDigest,
          association.coreProposalRevision,
          association.coreProposalDigest,
        ]) !==
          managerDigest([
            binding.targetTaskId,
            binding.targetTaskId,
            record.taskId,
            binding.envelopeDigest,
            record.proposalRevision,
            record.proposalDigest,
            record.proposalRevision,
            record.proposalDigest,
          ]) ||
        record.stepIds.some((stepId) => !snapshot.steps.some((step) => step.stepId === stepId)) ||
        (record.snapshot &&
          (managerDigest(record.snapshot.binding) !== managerDigest(snapshot.binding) ||
            snapshot.taskRevision < record.snapshot.taskRevision ||
            snapshot.resultRevision < record.snapshot.resultRevision))
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      const next = { ...record, phase: "published" as const, snapshot };
      this.save(next);
      return next;
    });
  }
}
