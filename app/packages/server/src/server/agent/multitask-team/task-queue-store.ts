import { randomUUID, createHash } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import { teamAssignmentDigest } from "./assignments.js";

const id = z.string().min(1).max(128);
export const QueuedTaskContractSchema = z.object({
  id,
  agentId: id,
  objective: z.string().trim().min(1).max(200_000),
  expectedOutputs: z.array(z.string().min(1).max(4000)).default([]),
  completionCriteria: z.array(z.string().min(1).max(4000)).default([]),
  dependsOn: z.array(id).default([]),
  onDependencyFailure: z.enum(["block", "continue"]).default("block"),
  notifyOnFinish: z.boolean().optional(),
});
export type QueuedTaskContract = z.infer<typeof QueuedTaskContractSchema>;
const phase = z.enum([
  "queued",
  "leased",
  "initializing",
  "running",
  "completed",
  "failed",
  "blocked",
  "cancelled",
  "recovery_required",
]);
const TaskSchema = QueuedTaskContractSchema.extend({
  phase,
  attempts: z.number().int().nonnegative(),
  availableAt: z.number().finite(),
  lease: z.object({ token: id, owner: id, expiresAt: z.number().finite() }).optional(),
  messageId: id.optional(),
  result: z.string().max(16_000).optional(),
  reason: z
    .enum([
      "dependency_failed",
      "dispatch_failed",
      "lease_expired",
      "cancelled",
      "authority_denied",
      "initialization_failed",
    ])
    .optional(),
});
export type QueuedTask = z.infer<typeof TaskSchema>;
const BatchSchema = z.object({
  version: z.literal(1),
  id,
  parentId: id,
  requestId: id,
  authorityKey: z.string().min(1),
  digest: z.string(),
  revision: z.number().int().nonnegative(),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
  tasks: z.array(TaskSchema),
});
export type QueuedTaskBatch = z.infer<typeof BatchSchema>;

interface Database {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...values: unknown[]): Record<string, unknown> | undefined;
    all(...values: unknown[]): Array<Record<string, unknown>>;
    run(...values: unknown[]): unknown;
  };
  close(): void;
}
const active = new Set<QueuedTask["phase"]>(["queued", "leased", "initializing", "running"]);
const unsuccessful = new Set<QueuedTask["phase"]>([
  "failed",
  "blocked",
  "cancelled",
  "recovery_required",
]);
function invalid(message: string): Error {
  return new Error(`AGENT_MULTITASK_DISPATCH_INVALID: ${message}`);
}
function batchId(parentId: string, requestId: string): string {
  return createHash("sha256")
    .update(JSON.stringify([parentId, requestId]))
    .digest("hex");
}

/** Validate the entire graph before publishing any tasks. No worker-count ceiling. */
export function validateTaskGraph(input: unknown): QueuedTaskContract[] {
  const tasks = z.array(QueuedTaskContractSchema).min(1).parse(input);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  if (byId.size !== tasks.length) throw invalid("Task identifiers must be unique.");
  const indegrees = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const task of tasks) {
    const deps = new Set(task.dependsOn);
    if (deps.size !== task.dependsOn.length) throw invalid("Task dependencies must be unique.");
    indegrees.set(task.id, deps.size);
    for (const dependency of deps) {
      if (!byId.has(dependency)) throw invalid("Every dependency must name a task in this batch.");
      dependents.set(dependency, [...(dependents.get(dependency) ?? []), task.id]);
    }
  }
  const ready = tasks.filter((task) => !task.dependsOn.length).map((task) => task.id);
  for (let cursor = 0; cursor < ready.length; cursor++)
    for (const dependent of dependents.get(ready[cursor]) ?? []) {
      const remaining = indegrees.get(dependent)! - 1;
      indegrees.set(dependent, remaining);
      if (!remaining) ready.push(dependent);
    }
  if (ready.length !== tasks.length) throw invalid("Task dependencies must not contain a cycle.");
  return tasks;
}

/** Transactional task metadata. AgentManager remains the sole conversation/runtime owner. */
export class TaskQueueStore {
  private readonly database: Database;

  constructor(file: string) {
    let opened: Database | undefined;
    try {
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      try {
        closeSync(openSync(file, "wx", 0o600));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      if (!lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()) throw new Error();
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
        DatabaseSync: new (filename: string) => Database;
      };
      opened = new DatabaseSync(file);
      this.database = opened;
      this.database.exec(
        "PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=5000;",
      );
      if (
        this.database.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete" ||
        this.database.prepare("PRAGMA synchronous").get()?.synchronous !== 3
      )
        throw new Error();
      this.database.exec(`CREATE TABLE IF NOT EXISTS multitask_batches (
        id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, request_id TEXT NOT NULL,
        active INTEGER NOT NULL, body TEXT NOT NULL, UNIQUE(parent_id, request_id)
      ); CREATE INDEX IF NOT EXISTS multitask_active ON multitask_batches(active, id);
      CREATE INDEX IF NOT EXISTS multitask_parent ON multitask_batches(parent_id, id);`);
    } catch {
      try {
        opened?.close();
      } catch {
        /* Keep the original redacted opening failure. */
      }
      throw invalid(
        "The durable task queue could not be opened. Preserve its storage for recovery.",
      );
    }
  }

  close(): void {
    this.database.close();
  }

  private transaction<T>(operation: () => T): T {
    let began = false;
    try {
      this.database.exec("BEGIN IMMEDIATE");
      began = true;
      const result = operation();
      this.database.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        if (began) this.database.exec("ROLLBACK");
      } catch {
        throw invalid(
          "Task metadata rollback could not be confirmed. Preserve storage for recovery.",
        );
      }
      if (error instanceof Error && error.message.startsWith("AGENT_MULTITASK_DISPATCH_INVALID:"))
        throw error;
      throw invalid("Task metadata could not be saved. Inspect the queue before retrying.");
    }
  }

  private read(key: string): QueuedTaskBatch | null {
    try {
      const row = this.database.prepare("SELECT body FROM multitask_batches WHERE id=?").get(key);
      if (!row) return null;
      const batch = BatchSchema.parse(JSON.parse(String(row.body)));
      if (batch.id !== key || batchId(batch.parentId, batch.requestId) !== key) throw new Error();
      validateTaskGraph(batch.tasks);
      return batch;
    } catch {
      throw invalid("Saved task metadata is invalid. Preserve it and inspect the existing agents.");
    }
  }

  private save(batch: QueuedTaskBatch): void {
    this.database
      .prepare(`INSERT INTO multitask_batches(id,parent_id,request_id,active,body)
      VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active,body=excluded.body`)
      .run(
        batch.id,
        batch.parentId,
        batch.requestId,
        Number(batch.tasks.some((task) => active.has(task.phase))),
        JSON.stringify(batch),
      );
  }

  enqueue(input: {
    parentId: string;
    requestId: string;
    authorityKey: string;
    tasks: unknown;
    now: number;
  }): QueuedTaskBatch {
    id.parse(input.parentId);
    id.parse(input.requestId);
    const tasks = validateTaskGraph(input.tasks);
    const digest = teamAssignmentDigest({ tasks, authorityKey: input.authorityKey });
    const key = batchId(input.parentId, input.requestId);
    return this.transaction(() => {
      const existing = this.read(key);
      if (existing) {
        if (existing.digest !== digest)
          throw invalid("This queue request already belongs to different tasks or authority.");
        return existing;
      }
      const batch = BatchSchema.parse({
        ...input,
        id: key,
        version: 1,
        digest,
        revision: 0,
        createdAt: input.now,
        updatedAt: input.now,
        tasks: tasks.map((task) =>
          Object.assign(task, {
            phase: "queued",
            attempts: 0,
            availableAt: input.now,
          }),
        ),
      });
      this.save(batch);
      return batch;
    });
  }

  get(parentId: string, requestId: string): QueuedTaskBatch | null {
    return this.read(batchId(parentId, requestId));
  }

  /** Synchronous final admission check, including tasks owned by another parent. */
  hasPendingAgentWork(agentId: string): boolean {
    const rows = this.database.prepare("SELECT body FROM multitask_batches WHERE active=1").all();
    return rows.some((row) => {
      const batch = BatchSchema.parse(JSON.parse(String(row.body)));
      return batch.tasks.some(
        (task) =>
          active.has(task.phase) && (task.agentId === agentId || batch.parentId === agentId),
      );
    });
  }

  /** Page sizes bound reads, not execution concurrency. Continue with the last returned id. */
  list(
    input: { parentId?: string; activeOnly?: boolean; after?: string; limit?: number } = {},
  ): QueuedTaskBatch[] {
    const limit = input.limit ?? 100;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
      throw invalid("Invalid queue page size.");
    try {
      const rows = this.database
        .prepare(`SELECT id FROM multitask_batches
      WHERE id > ? AND (? IS NULL OR parent_id=?) AND (?=0 OR active=1) ORDER BY id LIMIT ?`)
        .all(
          input.after ?? "",
          input.parentId ?? null,
          input.parentId ?? null,
          Number(input.activeOnly ?? false),
          limit,
        );
      return rows.map((row) => this.read(String(row.id))!);
    } catch {
      throw invalid("Saved tasks cannot be listed. Preserve storage for recovery.");
    }
  }

  private change<T>(
    parentId: string,
    requestId: string,
    now: number,
    change: (batch: QueuedTaskBatch) => T,
  ): T {
    if (!Number.isFinite(now)) throw invalid("Invalid task timestamp.");
    return this.transaction(() => {
      const batch = this.get(parentId, requestId);
      if (!batch) throw invalid("Saved task batch was not found for this coordinator.");
      const before = JSON.stringify(batch);
      const result = change(batch);
      if (JSON.stringify(batch) !== before) {
        batch.revision++;
        batch.updatedAt = now;
        this.save(batch);
      }
      return result;
    });
  }

  claim(
    parentId: string,
    requestId: string,
    owner: string,
    now: number,
    leaseMs: number,
  ): QueuedTask | null {
    id.parse(owner);
    if (!Number.isFinite(now) || !Number.isFinite(leaseMs) || leaseMs <= 0)
      throw invalid("Invalid task lease.");
    return this.change(parentId, requestId, now, (batch) => {
      this.expire(batch, now);
      const byId = new Map(batch.tasks.map((task) => [task.id, task]));
      // Iterate to propagate failures even when tasks were submitted in reverse dependency order.
      for (let changed = true; changed; ) {
        changed = false;
        for (const task of batch.tasks)
          if (
            task.phase === "queued" &&
            task.onDependencyFailure === "block" &&
            task.dependsOn.some((dependency) => unsuccessful.has(byId.get(dependency)!.phase))
          ) {
            task.phase = "blocked";
            task.reason = "dependency_failed";
            changed = true;
          }
      }
      const task = batch.tasks.find(
        (candidate) =>
          candidate.phase === "queued" &&
          candidate.availableAt <= now &&
          candidate.dependsOn.every((dependency) => {
            const state = byId.get(dependency)!.phase;
            return (
              state === "completed" ||
              (candidate.onDependencyFailure === "continue" && unsuccessful.has(state))
            );
          }),
      );
      if (!task) return null;
      task.phase = "leased";
      task.lease = { token: randomUUID(), owner, expiresAt: now + leaseMs };
      task.attempts++;
      return task;
    });
  }

  private expire(batch: QueuedTaskBatch, now: number): void {
    for (const task of batch.tasks) {
      if (!task.lease || task.lease.expiresAt > now) continue;
      if (task.phase === "leased") task.phase = "queued";
      if (task.phase === "running" || task.phase === "initializing") {
        task.phase = "recovery_required";
        task.reason = "lease_expired";
      }
      task.lease = undefined;
    }
  }

  transition(input: {
    parentId: string;
    requestId: string;
    taskId: string;
    token: string;
    now: number;
    update:
      | { kind: "renew"; leaseMs: number }
      | { kind: "dispatch" }
      | { kind: "initialize" }
      | { kind: "initialization_unknown" }
      | { kind: "defer"; delayMs: number }
      | { kind: "finish"; success: boolean; result?: string }
      | { kind: "deny" };
  }): QueuedTask {
    return this.change(input.parentId, input.requestId, input.now, (batch) => {
      const task = batch.tasks.find((item) => item.id === input.taskId);
      if (!task?.lease || task.lease.token !== input.token || task.lease.expiresAt <= input.now)
        throw invalid("Task lease is no longer current. Inspect the saved task before retrying.");
      this.applyTransition(task, input.update, input.now);
      return task;
    });
  }

  private applyTransition(
    task: QueuedTask,
    update: Parameters<TaskQueueStore["transition"]>[0]["update"],
    now: number,
  ): void {
    if (update.kind === "renew") {
      if (!Number.isFinite(update.leaseMs) || update.leaseMs <= 0)
        throw invalid("Invalid task lease.");
      task.lease!.expiresAt = now + update.leaseMs;
      return;
    }
    if (update.kind === "dispatch") {
      if (!["leased", "initializing"].includes(task.phase))
        throw invalid("This task already crossed prompt admission.");
      task.phase = "running";
      task.messageId = randomUUID();
      return;
    }
    if (update.kind === "initialize") {
      if (task.phase !== "leased") throw invalid("Only a reserved task may initialize a provider.");
      task.phase = "initializing";
      return;
    }
    if (update.kind === "initialization_unknown") {
      if (task.phase !== "initializing") throw invalid("This task has no current initialization.");
      task.phase = "recovery_required";
      task.reason = "initialization_failed";
      task.lease = undefined;
      return;
    }
    if (update.kind === "defer") {
      if (task.phase !== "leased" || !Number.isFinite(update.delayMs) || update.delayMs < 0)
        throw invalid("Only a task without prompt effects can be deferred.");
      task.phase = "queued";
      task.availableAt = now + update.delayMs;
    } else if (update.kind === "deny") {
      if (task.phase !== "leased") throw invalid("An admitted task requires inspection.");
      task.phase = "failed";
      task.reason = "authority_denied";
    } else {
      if (task.phase !== "running") throw invalid("Only an admitted task can finish.");
      task.phase = update.success ? "completed" : "failed";
      task.result = update.result?.slice(0, 16_000);
      task.reason = update.success ? undefined : "dispatch_failed";
    }
    task.lease = undefined;
  }

  /** Resume only the exact host-proven cancelled waiting rows in one durable transaction. */
  resumeWaiting(input: {
    parentId: string;
    requestId: string;
    revision: number;
    authorityKey: string;
    now: number;
    rows: { contract: QueuedTaskContract; attempts: number; availableAt: number }[];
    assertCurrent(): void;
  }): QueuedTaskBatch {
    return this.change(input.parentId, input.requestId, input.now, (batch) => {
      input.assertCurrent();
      if (
        batch.revision !== input.revision ||
        batch.authorityKey !== input.authorityKey ||
        !input.rows.length ||
        new Set(input.rows.map((row) => row.contract.id)).size !== input.rows.length
      )
        throw invalid("Suspended task state or authority changed.");
      const selected = input.rows.map((expected) => {
        const actual = batch.tasks.find((row) => row.id === expected.contract.id);
        if (
          !actual ||
          actual.phase !== "cancelled" ||
          actual.reason !== "cancelled" ||
          actual.messageId ||
          actual.lease ||
          actual.attempts !== expected.attempts ||
          actual.availableAt !== expected.availableAt ||
          teamAssignmentDigest(QueuedTaskContractSchema.parse(actual)) !==
            teamAssignmentDigest(QueuedTaskContractSchema.parse(expected.contract))
        )
          throw invalid("Only exactly proven unstarted waiting tasks can resume.");
        return actual;
      });
      for (const row of selected) {
        row.phase = "queued";
        row.reason = undefined;
      }
      input.assertCurrent();
      return batch;
    });
  }

  /** Cancellation stops eligibility; the execution adapter owns interruption of an admitted turn. */
  cancel(
    parentId: string,
    requestId: string,
    revision: number,
    now: number,
    onlyWaiting = false,
  ): QueuedTaskBatch {
    return this.change(parentId, requestId, now, (batch) => {
      if (batch.revision !== revision)
        throw invalid("Task state changed. Refresh before cancelling.");
      for (const task of batch.tasks) {
        if (!active.has(task.phase)) continue;
        if (onlyWaiting && (task.phase === "running" || task.phase === "initializing")) continue;
        task.phase = "cancelled";
        task.reason = "cancelled";
        task.lease = undefined;
      }
      return batch;
    });
  }
}
