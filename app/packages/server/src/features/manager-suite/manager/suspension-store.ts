import { z } from "zod";
import { ManagerPeerBindingSchema } from "@getpaseo/protocol/manager-peer";
import {
  QueuedTaskContractSchema,
  type QueuedTaskBatch,
} from "../../../server/agent/multitask-team/index.js";
import { ManagerDurablePrincipalSchema } from "./principal.js";
import type { ManagerDatabase } from "./database.js";
import type { ManagerExecutionRecord } from "./execution-store.js";
import type { StoredManagerTask } from "./store.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { managerProducerQueueTaskId } from "./queue-identity.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const Row = z
  .object({
    contract: z.lazy(() => QueuedTaskContractSchema),
    phase: z.enum(["queued", "leased"]),
    attempts: z.number().int().nonnegative(),
    availableAt: z.number().finite(),
  })
  .strict();
export const ManagerSuspensionSchema = z
  .object({
    version: z.literal(1),
    id: Digest,
    taskId: Id,
    graphId: Digest,
    parentId: Id,
    requestId: Id,
    binding: ManagerPeerBindingSchema,
    principal: ManagerDurablePrincipalSchema,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    executionGeneration: z.number().int().nonnegative(),
    role: z.enum(["producer", "reviewer"]),
    resultRevision: z.number().int().nonnegative(),
    batchId: Id,
    batchDigest: Digest,
    batchRevision: z.number().int().nonnegative(),
    rows: Row.array().min(1).max(100),
    state: z.enum(["reserved", "cancelled-proven", "resuming", "resumed", "uncertain"]),
    cancelledRevision: z.number().int().nonnegative().optional(),
    resumeOperation: z
      .object({
        requestId: Id,
        reservationId: Id,
        role: z.enum(["producer", "reviewer"]),
        stepIds: Id.array().max(100),
        attemptId: Id.optional(),
      })
      .strict()
      .refine((operation) =>
        operation.role === "producer"
          ? operation.stepIds.length > 0 &&
            new Set(operation.stepIds).size === operation.stepIds.length &&
            !operation.attemptId
          : operation.stepIds.length === 0 && !!operation.attemptId,
      )
      .optional(),
  })
  .strict();
export type ManagerSuspension = z.infer<typeof ManagerSuspensionSchema>;
export type ManagerResumeOperation = NonNullable<ManagerSuspension["resumeOperation"]>;

function contractDigest(value: unknown): string {
  return managerDigest(QueuedTaskContractSchema.parse(value));
}

/** Private causal receipt. Generic cancelled queue rows never become permission to resume. */
export class ManagerSuspensionStore {
  constructor(private readonly database: ManagerDatabase) {}

  private save(record: ManagerSuspension): void {
    const value = ManagerSuspensionSchema.parse(record);
    this.database
      .prepare(
        "INSERT INTO manager_records(kind,id,body) VALUES('suspension',?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body",
      )
      .run(value.id, JSON.stringify(value));
  }
  get(id: string): ManagerSuspension | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind='suspension' AND id=?")
      .get(id);
    if (!row) return null;
    try {
      const record = ManagerSuspensionSchema.parse(JSON.parse(String(row.body)));
      if (record.id !== id) throw new Error();
      return record;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }
  list(graphId?: string): ManagerSuspension[] {
    return this.database
      .prepare("SELECT id FROM manager_records WHERE kind='suspension'")
      .all()
      .map((row) => this.get(String(row.id))!)
      .filter((record) => !graphId || record.graphId === graphId);
  }

  private graphCurrent(record: ManagerSuspension, graph: ManagerExecutionRecord): boolean {
    return (
      graph.phase === "published" &&
      graph.id === record.graphId &&
      graph.taskId === record.taskId &&
      graph.proposalRevision === record.proposalRevision &&
      graph.proposalDigest === record.proposalDigest &&
      (graph.executionGeneration ?? 0) === record.executionGeneration &&
      graph.role === record.role &&
      graph.resultRevision === record.resultRevision &&
      managerDigest(graph.principal) === managerDigest(record.principal)
    );
  }

  private current(
    record: ManagerSuspension,
    graph: ManagerExecutionRecord,
    task: StoredManagerTask,
    completed = false,
  ): void {
    if (
      !task.delegation ||
      !task.task.approved ||
      !task.approvedEnvelope ||
      !task.durablePrincipal ||
      (completed
        ? ["cancelled", "failed", "uncertain"]
        : ["cancelled", "complete", "failed", "uncertain"]
      ).includes(task.task.state) ||
      !this.graphCurrent(record, graph) ||
      task.task.id !== record.taskId ||
      task.task.proposal.revision !== record.proposalRevision ||
      task.task.proposal.digest !== record.proposalDigest ||
      (task.executionPlan?.generation ?? 0) !== record.executionGeneration ||
      managerDigest(task.delegation.binding) !== managerDigest(record.binding) ||
      managerDigest(task.durablePrincipal) !== managerDigest(record.principal)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    if (
      record.rows.some(
        (row) =>
          !graph.contracts?.some(
            (contract) => contractDigest(contract) === contractDigest(row.contract),
          ),
      )
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  reserve(
    graph: ManagerExecutionRecord,
    task: StoredManagerTask,
    batch: QueuedTaskBatch,
  ): ManagerSuspension | null {
    if (
      !task.delegation ||
      batch.parentId !== graph.parentId ||
      batch.requestId !== graph.requestId ||
      !graph.contracts
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const rows = batch.tasks
      .filter((row) => ["queued", "leased"].includes(row.phase) && !row.messageId)
      .map((row) => ({
        contract: QueuedTaskContractSchema.parse(row),
        phase: row.phase,
        attempts: row.attempts,
        availableAt: row.availableAt,
      }));
    if (!rows.length) return null;
    const record = ManagerSuspensionSchema.parse({
      version: 1,
      id: managerDigest([graph.id, batch.id, batch.revision, "suspension"]),
      taskId: task.task.id,
      graphId: graph.id,
      parentId: graph.parentId,
      requestId: graph.requestId,
      binding: task.delegation.binding,
      principal: graph.principal,
      proposalRevision: graph.proposalRevision,
      proposalDigest: graph.proposalDigest,
      executionGeneration: graph.executionGeneration ?? 0,
      role: graph.role,
      resultRevision: graph.resultRevision,
      batchId: batch.id,
      batchDigest: batch.digest,
      batchRevision: batch.revision,
      rows,
      state: "reserved",
    });
    this.current(record, graph, task);
    return this.database.transaction(() => {
      const previous = this.get(record.id);
      if (previous) return previous;
      this.save(record);
      return record;
    });
  }

  matches(record: ManagerSuspension, batch: QueuedTaskBatch): boolean {
    return (
      record.batchId === batch.id &&
      record.batchDigest === batch.digest &&
      record.parentId === batch.parentId &&
      record.requestId === batch.requestId &&
      record.rows.every((expected) => {
        const actual = batch.tasks.find((row) => row.id === expected.contract.id);
        return (
          actual?.phase === "cancelled" &&
          actual.reason === "cancelled" &&
          !actual.messageId &&
          !actual.lease &&
          actual.attempts === expected.attempts &&
          actual.availableAt === expected.availableAt &&
          contractDigest(actual) === contractDigest(expected.contract)
        );
      })
    );
  }
  prove(id: string, batch: QueuedTaskBatch): void {
    this.database.transaction(() => {
      const record = this.get(id);
      if (
        !record ||
        record.state !== "reserved" ||
        batch.revision !== record.batchRevision + 1 ||
        !this.matches(record, batch)
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      this.save({ ...record, state: "cancelled-proven", cancelledRevision: batch.revision });
    });
  }
  available(
    graph: ManagerExecutionRecord,
    task: StoredManagerTask,
    batch: QueuedTaskBatch,
  ): ManagerSuspension | null {
    if (["cancelled", "complete", "failed", "uncertain"].includes(task.task.state)) return null;
    const record = this.list(graph.id).find(
      (receipt) =>
        receipt.state === "cancelled-proven" &&
        receipt.cancelledRevision === batch.revision &&
        this.matches(receipt, batch),
    );
    if (!record) return null;
    this.current(record, graph, task);
    return record;
  }
  begin(
    id: string,
    graph: ManagerExecutionRecord,
    task: StoredManagerTask,
    batch: QueuedTaskBatch,
    assertCurrent: () => void,
    operation: ManagerResumeOperation,
  ): ManagerSuspension {
    return this.database.transaction(() => {
      assertCurrent();
      const record = this.available(graph, task, batch);
      if (!record || record.id !== id) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      if (
        operation.role !== graph.role ||
        (graph.role === "reviewer" && operation.attemptId !== graph.requestId)
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      if (
        graph.role === "producer" &&
        record.rows.some(
          (row) =>
            !operation.stepIds.some(
              (stepId) =>
                managerProducerQueueTaskId(
                  task.task.id,
                  record.proposalRevision,
                  stepId,
                  record.executionGeneration,
                ) === row.contract.id,
            ),
        )
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      this.save({ ...record, state: "resuming", resumeOperation: operation });
      assertCurrent();
      return record;
    });
  }
  finish(id: string, batch: QueuedTaskBatch, assertCurrent: () => void): void {
    this.database.transaction(() => {
      assertCurrent();
      const record = this.get(id);
      if (
        !record ||
        record.state !== "resuming" ||
        batch.id !== record.batchId ||
        batch.digest !== record.batchDigest ||
        batch.revision !== record.cancelledRevision! + 1 ||
        !record.rows.every((expected) => {
          const actual = batch.tasks.find((row) => row.id === expected.contract.id);
          return (
            actual?.phase === "queued" &&
            !actual.messageId &&
            !actual.lease &&
            actual.attempts === expected.attempts &&
            actual.availableAt === expected.availableAt &&
            contractDigest(actual) === contractDigest(expected.contract)
          );
        })
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      this.save({ ...record, state: "resumed" });
      assertCurrent();
    });
  }
  uncertain(id: string): void {
    const record = this.get(id);
    if (record && record.state !== "resumed") this.save({ ...record, state: "uncertain" });
  }
  wasResumed(
    graph: ManagerExecutionRecord,
    task: StoredManagerTask,
    batch: QueuedTaskBatch,
    operation: ManagerResumeOperation,
  ): boolean {
    const record = this.list(graph.id).find(
      (receipt) =>
        receipt.state === "resumed" &&
        managerDigest(receipt.resumeOperation) === managerDigest(operation),
    );
    if (!record) return false;
    this.current(record, graph, task, true);
    return (
      batch.id === record.batchId &&
      batch.digest === record.batchDigest &&
      batch.revision >= record.cancelledRevision! + 1 &&
      record.rows.every((expected) => {
        const actual = batch.tasks.find((row) => row.id === expected.contract.id);
        return (
          actual &&
          actual.phase !== "cancelled" &&
          actual.attempts >= expected.attempts &&
          contractDigest(actual) === contractDigest(expected.contract)
        );
      })
    );
  }
}
