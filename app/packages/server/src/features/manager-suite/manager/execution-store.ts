import {
  ManagerExecutionWitnessSchema,
  type ManagerExecutionWitness,
  ManagerExecutionFailureReceiptSchema,
  type ManagerExecutionFailureReceipt,
} from "./native-evidence/index.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  ManagerPlacementSchema,
  ManagerResourceSelectionSchema,
  ManagerProposalSchema,
  type ManagerProposal,
  type ManagerDeliverable,
} from "@getpaseo/protocol/manager";
import {
  QueuedTaskContractSchema,
  type QueuedTaskContract,
} from "../../../server/agent/multitask-team/index.js";
import type { ManagerDatabase } from "./database.js";
import type { StoredManager, StoredManagerTask } from "./store.js";
import { ManagerDurablePrincipalSchema } from "./principal.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { managerEffectiveExecution } from "./effective-execution.js";
import {
  ManagerOutcomeAttemptSchema as OutcomeSchema,
  type ManagerOutcomeAttempt,
  type ManagerOutcomeReservation,
} from "./execution-outcome/index.js";
import { ManagerReviewInspectionReceiptSchema } from "../manager-review/index.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import { ManagerPeerReviewDispatchSchema } from "../manager-peer-evidence/index.js";
import { ManagerPeerExecutionRefSchema } from "@getpaseo/protocol/manager-peer-execution-ref";
import {
  ManagerPeerTerminalSchema,
  ManagerPeerExecutionReviewDispatchSchema,
  ManagerPeerExecutionDispatchSchema,
  type ManagerPeerTerminal,
} from "../manager-peer-execution/index.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const InspectionSchema = z
  .object({
    placement: ManagerPlacementSchema,
    availability: z.literal("available"),
    conversation: z.object({ provider: Id, nativeId: Id }).strict().optional(),
  })
  .strict();
const StepSchema = z
  .object({
    queueTaskId: Id,
    specialistId: Id,
    title: Id,
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    resource: ManagerResourceSelectionSchema,
    objective: z.string().min(1).max(200_000),
    dependsOn: z.array(Id),
    expectedOutputs: z.array(z.string()),
    completionCriteria: z.array(z.string()),
    dependencyFailure: z.enum(["block", "continue"]),
    state: z.enum(["prepared", "creating", "associated"]),
    inspection: InspectionSchema.optional(),
  })
  .strict();
export type ManagerExecutionStep = z.infer<typeof StepSchema>;
const ExecutionSchema = z
  .object({
    version: z.literal(1),
    id: Digest,
    taskId: Id,
    managerId: Id,
    principal: ManagerDurablePrincipalSchema,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    role: z.enum(["producer", "reviewer"]),
    resultRevision: z.number().int().nonnegative(),
    executionGeneration: z.number().int().nonnegative().optional(),
    phase: z.enum(["prepared", "staging", "published", "uncertain", "cancelled"]),
    parentId: Id,
    requestId: Id,
    batchId: Id.optional(),
    steps: z.array(StepSchema),
    contracts: z.array(z.lazy(() => QueuedTaskContractSchema)).optional(),
    runningDeadline: z.number().finite().optional(),
    inspectionDigest: Digest.optional(),
    inspectionReceipt: ManagerReviewInspectionReceiptSchema.optional(),
    /** Actual immutable source envelope associated before a native worker can run. */
    approvedEnvelope: ManagerProposalSchema.optional(),
    /** Exact source-global review packet; canonical target task identity is kept separate. */
    reviewDispatch: ManagerPeerReviewDispatchSchema.optional(),
    execution: ManagerPeerExecutionRefSchema.optional(),
    executionDispatch: z.lazy(() => ManagerPeerExecutionDispatchSchema).optional(),
    executionReviewDispatch: z.lazy(() => ManagerPeerExecutionReviewDispatchSchema).optional(),
  })
  .strict();
export type ManagerExecutionRecord = z.infer<typeof ExecutionSchema>;
export type ManagerExecutionReservation = Omit<
  ManagerExecutionRecord,
  "version" | "id" | "phase" | "contracts" | "batchId" | "runningDeadline" | "approvedEnvelope"
>;
const FailureRecordSchema = z
  .object({
    version: z.literal(1),
    executionId: Digest,
    taskId: Id,
    principal: ManagerDurablePrincipalSchema,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    executionGeneration: z.number().int().nonnegative(),
    receipt: ManagerExecutionFailureReceiptSchema,
  })
  .strict();
const DispatchContextSchema = z
  .object({
    executionId: Digest,
    queueTaskId: Id,
    execution: ManagerPeerExecutionRefSchema,
    terminals: z.array(z.lazy(() => ManagerPeerTerminalSchema)).max(100),
    text: z.string().max(64000),
    digest: Digest,
  })
  .strict();
export {
  ManagerExecutionWitnessSchema,
  type ManagerExecutionWitness,
} from "./native-evidence/index.js";
export {
  ManagerOutcomeAttemptSchema,
  type ManagerOutcomeAttempt,
  type ManagerOutcomeReservation,
} from "./execution-outcome/index.js";

/** Side-effect reservations and committed turn receipts only; the existing queue executes work. */
export class ManagerExecutionStore {
  constructor(
    private readonly database: ManagerDatabase,
    private readonly task: (id: string, principalKey: string) => StoredManagerTask | null,
    private readonly manager: (id: string, principalKey: string) => StoredManager,
    private readonly externalReviewReceipt?: (
      attemptId: string,
      principalKey: string,
    ) => z.infer<typeof ManagerReviewInspectionReceiptSchema> | null,
  ) {}

  private save(record: ManagerExecutionRecord): void {
    const value = ExecutionSchema.parse(record);
    this.database
      .prepare(
        `INSERT INTO manager_records(kind,id,body) VALUES('execution',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`,
      )
      .run(value.id, JSON.stringify(value));
  }

  get(id: string): ManagerExecutionRecord | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='execution' AND id=?")
      .get(id);
    if (!row) return null;
    try {
      const value = ExecutionSchema.parse(JSON.parse(String(row.body)));
      if (value.id !== id) throw new Error();
      return value;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  list(taskId?: string): ManagerExecutionRecord[] {
    return this.database
      .prepare("SELECT id FROM manager_records WHERE kind='execution'")
      .all()
      .map((row) => this.get(String(row.id))!)
      .filter((record) => !taskId || record.taskId === taskId);
  }

  reserve(input: ManagerExecutionReservation): ManagerExecutionRecord {
    return this.reserveMany([input])[0];
  }

  reserveMany(inputs: ManagerExecutionReservation[]): ManagerExecutionRecord[] {
    return this.database.transaction(() => inputs.map((input) => this.reserveOwned(input)));
  }

  private reserveOwned(input: ManagerExecutionReservation): ManagerExecutionRecord {
    const id = managerDigest([
      input.taskId,
      input.proposalRevision,
      input.role,
      input.role === "producer" ? 0 : input.resultRevision,
      input.parentId,
      input.steps.map((step) => step.queueTaskId),
      ...(input.executionGeneration ? [input.executionGeneration] : []),
    ]);
    const approved = this.assertApproved(
      input.taskId,
      input.principal.principalKey,
      input.proposalRevision,
      input.proposalDigest,
      input.principal.authorityKey,
      input.executionGeneration ?? 0,
    );
    const previous = this.get(id);
    const effective = managerEffectiveExecution(approved);
    if (
      (input.execution && managerDigest(input.execution) !== managerDigest(effective.execution)) ||
      (!input.execution && effective.execution.generation > 0)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (previous) {
      if (
        previous.principal.authorityKey !== input.principal.authorityKey ||
        previous.proposalDigest !== input.proposalDigest ||
        managerDigest(previous.principal) !== managerDigest(input.principal) ||
        managerDigest(previous.executionDispatch) !== managerDigest(input.executionDispatch) ||
        managerDigest(previous.executionReviewDispatch) !==
          managerDigest(input.executionReviewDispatch) ||
        managerDigest(previous.reviewDispatch) !== managerDigest(input.reviewDispatch)
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
      return previous;
    }
    const record = ExecutionSchema.parse({
      ...input,
      id,
      version: 1,
      phase: "prepared",
      approvedEnvelope: approved.approvedEnvelope,
    });
    this.save(record);
    return record;
  }

  assertApproved(
    taskId: string,
    principalKey: string,
    revision: number,
    digest: string,
    authorityKey: string,
    executionGeneration?: number,
  ): StoredManagerTask {
    const record = this.task(taskId, principalKey);
    if (
      !record?.task.approved ||
      !record.approvedEnvelope ||
      !record.durablePrincipal ||
      record.authorityKey !== authorityKey ||
      record.task.approved.proposalRevision !== revision ||
      record.task.approved.proposalDigest !== digest ||
      record.approvedEnvelope.digest !== digest ||
      ["cancelled", "failed", "uncertain"].includes(record.task.state) ||
      (executionGeneration !== undefined &&
        (record.executionPlan?.generation ?? 0) !== executionGeneration)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    return record;
  }

  /** Every prior source in a retained native context must remain exactly approved and freshly revalidated by the caller. */
  canReuseConversation(
    agentId: string,
    conversation: { provider: string; nativeId: string },
    proposal: ManagerProposal,
    principalKey: string,
    deliverables: ManagerDeliverable[] = [],
  ): boolean {
    const records = this.list().filter((record) =>
      record.steps.some(
        (step) =>
          step.inspection?.placement.agentId === agentId &&
          (!step.inspection.conversation ||
            managerDigest(step.inspection.conversation) === managerDigest(conversation)),
      ),
    );
    if (!records.length) return false;
    return records.every(
      (record) =>
        record.principal.principalKey === principalKey &&
        record.approvedEnvelope &&
        record.approvedEnvelope.sources.every((source) =>
          proposal.sources.some((current) => managerDigest(current) === managerDigest(source)),
        ) &&
        record.approvedEnvelope.sourceEvidence.every((source) =>
          proposal.sourceEvidence.some(
            (current) =>
              managerSourceEvidenceDigest(current) === managerSourceEvidenceDigest(source),
          ),
        ) &&
        (record.role !== "reviewer" ||
          Boolean(
            record.inspectionReceipt?.outputs.every((output) =>
              deliverables.some(
                (current) => managerDigest(current) === managerDigest(output.deliverable),
              ),
            ),
          )),
    );
  }

  beginStep(id: string, queueTaskId: string): ManagerExecutionRecord {
    return this.database.transaction(() => {
      const record = this.get(id);
      if (!record) throw new ManagerError("MANAGER_STORAGE_FAILED");
      const step = record.steps.find((item) => item.queueTaskId === queueTaskId);
      if (!step || step.state !== "prepared" || record.phase === "uncertain")
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      step.state = "creating";
      record.phase = "staging";
      this.save(record);
      return record;
    });
  }

  associate(id: string, queueTaskId: string, inspection: z.infer<typeof InspectionSchema>): void {
    this.database.transaction(() => {
      const record = this.get(id);
      if (!record) throw new ManagerError("MANAGER_STORAGE_FAILED");
      const step = record.steps.find((item) => item.queueTaskId === queueTaskId);
      const value = InspectionSchema.parse(inspection);
      if (
        !step ||
        step.hostId !== value.placement.hostId ||
        step.projectId !== value.placement.projectId ||
        step.workspaceId !== value.placement.workspaceId
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      if (
        step.inspection &&
        (managerDigest(step.inspection.placement) !== managerDigest(value.placement) ||
          (step.inspection.conversation &&
            managerDigest(step.inspection.conversation) !== managerDigest(value.conversation)))
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      step.inspection = value;
      step.state = "associated";
      this.save(record);
    });
  }

  publish(id: string, contracts: QueuedTaskContract[], batchId?: string): ManagerExecutionRecord {
    return this.database.transaction(() => {
      const record = this.get(id);
      if (!record) throw new ManagerError("MANAGER_STORAGE_FAILED");
      if (
        record.steps.some((step) => !step.inspection || step.state !== "associated") ||
        record.phase === "uncertain"
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      if (record.contracts && managerDigest(record.contracts) !== managerDigest(contracts))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      record.contracts = contracts;
      if (batchId) {
        record.batchId = batchId;
        record.phase = "published";
      } else if (record.phase === "prepared") record.phase = "staging";
      this.save(record);
      return record;
    });
  }

  mark(id: string, phase: "uncertain" | "cancelled"): void {
    this.database.transaction(() => {
      const record = this.get(id);
      if (record) {
        record.phase = phase;
        this.save(record);
      }
    });
  }

  startDeadline(id: string, seconds: number, now: number): number {
    return this.database.transaction(() => {
      const record = this.get(id);
      if (!record) throw new ManagerError("MANAGER_STORAGE_FAILED");
      record.runningDeadline ??= now + seconds * 1000;
      this.save(record);
      return record.runningDeadline;
    });
  }

  byGraph(parentId: string, tasks: readonly QueuedTaskContract[]): ManagerExecutionRecord | null {
    const keys = tasks.map((task) => task.id);
    return (
      this.list().find(
        (record) =>
          record.parentId === parentId &&
          record.contracts &&
          record.contracts.length === keys.length &&
          record.contracts.every((task) => keys.includes(task.id)),
      ) ?? null
    );
  }

  recordWitness(witness: ManagerExecutionWitness): void {
    const parsed = ManagerExecutionWitnessSchema.parse(witness);
    const record = this.list().find(
      (item) =>
        item.parentId === parsed.parentId &&
        item.requestId === parsed.requestId &&
        item.steps.some((step) => step.queueTaskId === parsed.queueTaskId),
    );
    if (!record) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const step = record.steps.find((item) => item.queueTaskId === parsed.queueTaskId)!;
    if (
      !step.inspection ||
      step.inspection.placement.agentId !== parsed.agentId ||
      step.hostId !== parsed.hostId ||
      (step.inspection.conversation &&
        managerDigest(step.inspection.conversation) !== managerDigest(parsed.conversation))
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const id = managerDigest([parsed.queueTaskId, parsed.messageId]);
    this.database.transaction(() => {
      step.inspection!.conversation = parsed.conversation;
      this.save(record);
      const existing = this.database
        .prepare("SELECT body FROM manager_records WHERE kind='execution-witness' AND id=?")
        .get(id);
      if (existing && managerDigest(JSON.parse(String(existing.body))) !== managerDigest(parsed))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      if (!existing)
        this.database
          .prepare("INSERT INTO manager_records(kind,id,body) VALUES('execution-witness',?,?)")
          .run(id, JSON.stringify(parsed));
    });
  }

  getExecutionWitness(
    queueTaskId: string,
    messageId: string,
    principalKey: string,
  ): ManagerExecutionWitness | null {
    const record = this.list().find(
      (item) =>
        item.principal.principalKey === principalKey &&
        item.steps.some((step) => step.queueTaskId === queueTaskId),
    );
    if (!record) throw new ManagerError("MANAGER_ACCESS_DENIED");
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='execution-witness' AND id=?")
      .get(managerDigest([queueTaskId, messageId]));
    if (!row) return null;
    try {
      return ManagerExecutionWitnessSchema.parse(JSON.parse(String(row.body)));
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  saveDispatchContext(input: {
    executionId: string;
    queueTaskId: string;
    execution: z.infer<typeof ManagerPeerExecutionRefSchema>;
    terminals: ManagerPeerTerminal[];
    text: string;
    digest: string;
  }): void {
    this.database.transaction(() => {
      const record = this.get(input.executionId);
      if (!record || !record.steps.some((step) => step.queueTaskId === input.queueTaskId))
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
      this.assertApproved(
        record.taskId,
        record.principal.principalKey,
        record.proposalRevision,
        record.proposalDigest,
        record.principal.authorityKey,
        record.executionGeneration ?? 0,
      );
      if (
        input.execution.generation !== (record.executionGeneration ?? 0) ||
        (record.execution && managerDigest(record.execution) !== managerDigest(input.execution)) ||
        input.digest !== createHash("sha256").update(input.text, "utf8").digest("hex")
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      const value = DispatchContextSchema.parse(input);
      const id = managerDigest([record.id, input.queueTaskId]);
      const row = this.database
        .prepare("SELECT body FROM manager_records WHERE kind='dispatch-context' AND id=?")
        .get(id);
      if (row && managerDigest(JSON.parse(String(row.body))) !== managerDigest(value))
        throw new ManagerError("MANAGER_RESULT_STALE");
      if (!row)
        this.database
          .prepare("INSERT INTO manager_records(kind,id,body) VALUES('dispatch-context',?,?)")
          .run(id, JSON.stringify(value));
    });
  }

  getDispatchContext(executionId: string, queueTaskId: string, principalKey: string) {
    const record = this.get(executionId);
    if (!record || record.principal.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='dispatch-context' AND id=?")
      .get(managerDigest([executionId, queueTaskId]));
    if (!row) return null;
    try {
      const value = DispatchContextSchema.parse(JSON.parse(String(row.body)));
      if (
        value.executionId !== record.id ||
        value.queueTaskId !== queueTaskId ||
        value.digest !== createHash("sha256").update(value.text, "utf8").digest("hex")
      )
        throw new Error();
      return value;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  private assertFailureAssociation(
    record: ManagerExecutionRecord,
    receipt: ManagerExecutionFailureReceipt,
  ): void {
    const step = record.steps.find((candidate) => candidate.queueTaskId === receipt.queueTaskId);
    if (
      !step?.inspection?.conversation ||
      record.parentId !== receipt.parentId ||
      record.requestId !== receipt.requestId ||
      step.inspection.placement.agentId !== receipt.agentId ||
      step.hostId !== receipt.hostId ||
      managerDigest(step.inspection.conversation) !== managerDigest(receipt.conversation) ||
      receipt.objectiveDigest !== createHash("sha256").update(step.objective, "utf8").digest("hex")
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  recordFailureReceipt(receipt: ManagerExecutionFailureReceipt): void {
    const parsed = ManagerExecutionFailureReceiptSchema.parse(receipt);
    const record = this.list().find(
      (graph) =>
        graph.parentId === parsed.parentId &&
        graph.requestId === parsed.requestId &&
        graph.steps.some((step) => step.queueTaskId === parsed.queueTaskId),
    );
    if (!record) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    this.assertFailureAssociation(record, parsed);
    const id = managerDigest([parsed.queueTaskId, parsed.messageId]);
    const value = FailureRecordSchema.parse({
      version: 1,
      executionId: record.id,
      taskId: record.taskId,
      principal: record.principal,
      proposalRevision: record.proposalRevision,
      proposalDigest: record.proposalDigest,
      executionGeneration: record.executionGeneration ?? 0,
      receipt: parsed,
    });
    this.database.transaction(() => {
      this.assertApproved(
        record.taskId,
        record.principal.principalKey,
        record.proposalRevision,
        record.proposalDigest,
        record.principal.authorityKey,
        record.executionGeneration ?? 0,
      );
      if (managerDigest(this.get(record.id)) !== managerDigest(record))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (
        this.database
          .prepare("SELECT body FROM manager_records WHERE kind='execution-witness' AND id=?")
          .get(id)
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const existing = this.database
        .prepare("SELECT body FROM manager_records WHERE kind='execution-failure' AND id=?")
        .get(id);
      if (existing && managerDigest(JSON.parse(String(existing.body))) !== managerDigest(value))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      if (!existing)
        this.database
          .prepare("INSERT INTO manager_records(kind,id,body) VALUES('execution-failure',?,?)")
          .run(id, JSON.stringify(value));
    });
  }

  getExecutionFailureReceipt(
    queueTaskId: string,
    messageId: string,
    principalKey: string,
  ): ManagerExecutionFailureReceipt | null {
    const record = this.list().find(
      (graph) =>
        graph.principal.principalKey === principalKey &&
        graph.steps.some((step) => step.queueTaskId === queueTaskId),
    );
    if (!record) throw new ManagerError("MANAGER_ACCESS_DENIED");
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='execution-failure' AND id=?")
      .get(managerDigest([queueTaskId, messageId]));
    if (!row) return null;
    let value: z.infer<typeof FailureRecordSchema>;
    try {
      value = FailureRecordSchema.parse(JSON.parse(String(row.body)));
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
    if (
      value.executionId !== record.id ||
      value.taskId !== record.taskId ||
      value.receipt.queueTaskId !== queueTaskId ||
      value.receipt.messageId !== messageId ||
      value.proposalRevision !== record.proposalRevision ||
      value.proposalDigest !== record.proposalDigest ||
      value.executionGeneration !== (record.executionGeneration ?? 0) ||
      managerDigest(value.principal) !== managerDigest(record.principal)
    )
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    this.assertFailureAssociation(record, value.receipt);
    return value.receipt;
  }

  getReviewInspectionReceipt(attemptId: string, principalKey: string) {
    const record = this.list().find(
      (item) =>
        item.principal.principalKey === principalKey &&
        item.role === "reviewer" &&
        item.steps.some((step) => step.queueTaskId === attemptId),
    );
    if (!record?.inspectionReceipt)
      return this.externalReviewReceipt?.(attemptId, principalKey) ?? null;
    return ManagerReviewInspectionReceiptSchema.parse(record.inspectionReceipt);
  }

  getOutcomeWitness(messageId: string, principalKey: string): ManagerOutcomeAttempt | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='outcome' AND id=?")
      .get(managerDigest(messageId));
    if (!row) return null;
    let record: ManagerOutcomeAttempt;
    try {
      record = OutcomeSchema.parse(JSON.parse(String(row.body)));
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
    if (record.messageId !== messageId || record.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return record;
  }

  listOutcomeAttempts(taskId: string, principalKey: string): ManagerOutcomeAttempt[] {
    return this.database
      .prepare("SELECT body FROM manager_records WHERE kind='outcome'")
      .all()
      .map((row) => {
        try {
          return OutcomeSchema.parse(JSON.parse(String(row.body)));
        } catch {
          throw new ManagerError("MANAGER_STORAGE_FAILED");
        }
      })
      .filter((record) => record.taskId === taskId && record.principalKey === principalKey);
  }

  private checkOutcome(input: ManagerOutcomeReservation): void {
    const stored = this.assertApproved(
      input.taskId,
      input.principalKey,
      input.proposalRevision,
      input.proposalDigest,
      input.authorityKey,
    );
    const receipt = stored.task.review
      ? this.getReviewInspectionReceipt(stored.task.review.attemptId, input.principalKey)
      : null;
    if (
      stored.task.resultRevision !== input.resultRevision ||
      stored.task.review?.status !== "passed" ||
      managerDigest(stored.task.review) !== input.reviewDigest ||
      receipt?.inspectionDigest !== input.inspectionDigest
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  }

  private saveOutcome(record: ManagerOutcomeAttempt): void {
    this.database
      .prepare(
        `INSERT INTO manager_records(kind,id,body) VALUES('outcome',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`,
      )
      .run(managerDigest(record.messageId), JSON.stringify(OutcomeSchema.parse(record)));
  }

  reserveOutcomeAttempt(input: ManagerOutcomeReservation): ManagerOutcomeAttempt {
    return this.database.transaction(() => {
      this.checkOutcome(input);
      const old = this.getOutcomeWitness(input.messageId, input.principalKey);
      if (old) {
        const { version: _version, state: _state, witness: _witness, ...reserved } = old;
        if (managerDigest(input) !== managerDigest(reserved))
          throw new ManagerError("MANAGER_REQUEST_CONFLICT");
        return old;
      }
      const record = OutcomeSchema.parse({ ...input, version: 1, state: "reserved" });
      this.saveOutcome(record);
      return record;
    });
  }

  beginOutcomeAttempt(messageId: string, principalKey: string): ManagerOutcomeAttempt {
    return this.database.transaction(() => {
      const record = this.getOutcomeWitness(messageId, principalKey);
      if (!record) throw new ManagerError("MANAGER_INVALID_REQUEST");
      this.checkOutcome(record);
      if (record.state !== "reserved") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      record.state = "dispatching";
      this.saveOutcome(record);
      return record;
    });
  }

  markOutcomeUncertain(messageId: string, principalKey: string): void {
    this.database.transaction(() => {
      const record = this.getOutcomeWitness(messageId, principalKey);
      if (record && record.state !== "completed") {
        record.state = "uncertain";
        this.saveOutcome(record);
      }
    });
  }

  recordOutcomeWitness(
    input: ManagerOutcomeReservation & { witness: ManagerExecutionWitness },
  ): void {
    this.database.transaction(() => {
      this.checkOutcome(input);
      const record = this.getOutcomeWitness(input.messageId, input.principalKey);
      if (!record || !["dispatching", "completed"].includes(record.state))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const { witness, ...body } = input;
      const { version: _version, state: _state, witness: _oldWitness, ...oldBody } = record;
      if (managerDigest(body) !== managerDigest(oldBody) || witness.messageId !== record.messageId)
        throw new ManagerError("MANAGER_REQUEST_CONFLICT");
      const task = this.task(record.taskId, record.principalKey)!;
      const { identity } = this.manager(task.task.managerId, record.principalKey);
      if (
        witness.agentId !== identity.agentId ||
        witness.hostId !== identity.hostId ||
        witness.parentId !== identity.agentId
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      if (record.witness && managerDigest(record.witness) !== managerDigest(witness))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      record.witness = ManagerExecutionWitnessSchema.parse(witness);
      record.state = "completed";
      this.saveOutcome(record);
    });
  }
}
