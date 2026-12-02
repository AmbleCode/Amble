import { randomUUID } from "node:crypto";
import type { ManagerQueueHooks } from "../../../features/manager-suite/manager/index.js";
import {
  TaskQueueStore,
  validateTaskGraph,
  type QueuedTask,
  type QueuedTaskBatch,
  type QueuedTaskContract,
} from "./task-queue-store.js";

export class TaskQueueBusy extends Error {}
export interface TaskQueueAdmission {
  key: string;
  assertCanRun(): void;
}
export interface TaskQueueExecution {
  assertCanRun(): void;
  run(
    prompt: string,
    messageId: string,
    assertCanRun: () => void,
  ): Promise<{ success: boolean; result?: string }>;
  dispose(): void;
}
export interface TaskQueuePorts {
  authorize(
    parentId: string,
    tasks: QueuedTaskContract[],
    assertActive: () => void,
  ): Promise<TaskQueueAdmission>;
  prepare(
    batch: QueuedTaskBatch,
    task: QueuedTask,
    assertCurrent: () => void,
    initialization: { begin(): void },
  ): Promise<TaskQueueExecution>;
  subscribe(wake: () => void): () => void;
  warn(): void;
  now?(): number;
  onManagerHooksChanged?(): void;
}

function invalid(message: string): Error {
  return new Error(`AGENT_MULTITASK_DISPATCH_INVALID: ${message}`);
}

export function queuedTaskPrompt(batch: QueuedTaskBatch, task: QueuedTask): string {
  const dependencies = batch.tasks
    .filter((item) => task.dependsOn.includes(item.id))
    .map((item) => ({
      taskId: item.id,
      status: item.phase,
      result: item.result ?? null,
    }));
  return `${task.objective}\n\nTask contract:\n${JSON.stringify({
    expectedOutputs: task.expectedOutputs,
    completionCriteria: task.completionCriteria,
    dependencyResults: dependencies,
  })}`;
}

/** Schedules metadata eligibility; injected operations retain native agent execution and authority. */
export class TaskQueueService {
  private readonly owner = randomUUID();
  private readonly pending = new Map<
    string,
    { batch: QueuedTaskBatch; task: QueuedTask; renewAt: number }
  >();
  private readonly agents = new Set<string>();
  private stopped = false;
  private disposed = false;
  private started = false;
  private waking = false;
  private unsubscribe?: () => void;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly leaseMs = 30_000;
  private managerHooks?: ManagerQueueHooks;

  constructor(
    readonly store: TaskQueueStore,
    private readonly ports: TaskQueuePorts,
  ) {}

  setManagerHooks(hooks: ManagerQueueHooks | undefined): void {
    if (this.stopped) throw invalid("The task queue is shutting down.");
    this.managerHooks = hooks;
    this.ports.onManagerHooksChanged?.();
    this.wake();
  }

  getManagerHooks(): ManagerQueueHooks | undefined {
    return this.managerHooks;
  }

  private observed(batch: QueuedTaskBatch): void {
    try {
      this.managerHooks?.onTransition(batch);
    } catch {
      this.ports.warn();
    }
  }

  private now(): number {
    return this.ports.now?.() ?? Date.now();
  }

  async enqueue(input: {
    parentId: string;
    requestId: string;
    tasks: unknown;
    assertCanEnqueue?: () => void;
  }): Promise<QueuedTaskBatch> {
    if (this.stopped) throw invalid("The task queue is shutting down.");
    input.assertCanEnqueue?.();
    const tasks = validateTaskGraph(input.tasks);
    const admission = await this.ports.authorize(input.parentId, tasks, () => {
      if (this.stopped) throw invalid("The task queue is shutting down.");
      input.assertCanEnqueue?.();
    });
    if (this.stopped) throw invalid("The task queue is shutting down.");
    admission.assertCanRun();
    input.assertCanEnqueue?.();
    const batch = this.store.enqueue({
      ...input,
      tasks,
      authorityKey: admission.key,
      now: this.now(),
    });
    this.observed(batch);
    this.wake();
    return batch;
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.unsubscribe = this.ports.subscribe(() => this.wake());
    this.wake();
  }

  cancelWaiting(parentId: string, requestId: string, revision: number): QueuedTaskBatch {
    if (this.stopped) throw invalid("The task queue is shutting down.");
    const batch = this.store.cancel(parentId, requestId, revision, this.now(), true);
    this.observed(batch);
    this.wake();
    return batch;
  }

  /** Host suspension cleanup can retire waiting eligibility after stop, before the durable owner closes. */
  cancelWaitingForSuspension(
    parentId: string,
    requestId: string,
    journal?: {
      beforeCancel(batch: QueuedTaskBatch): void;
      afterCancel(batch: QueuedTaskBatch): void;
    },
  ): QueuedTaskBatch | null {
    if (this.disposed) return null;
    const current = this.store.get(parentId, requestId);
    if (!current) return null;
    let recorded = true;
    try {
      journal?.beforeCancel(current);
    } catch {
      recorded = false;
      this.ports.warn();
    }
    const batch = this.store.cancel(parentId, requestId, current.revision, this.now(), true);
    if (recorded) {
      try {
        journal?.afterCancel(batch);
      } catch {
        this.ports.warn();
      }
    }
    this.observed(batch);
    this.wake();
    return batch;
  }

  async resumeSuspendedWaiting(input: {
    parentId: string;
    requestId: string;
    revision: number;
    rows: { contract: QueuedTaskContract; attempts: number; availableAt: number }[];
    assertCurrent(): void;
    onResumed(batch: QueuedTaskBatch): void;
  }): Promise<QueuedTaskBatch> {
    const guard = () => {
      if (this.stopped) throw invalid("The task queue is shutting down.");
      input.assertCurrent();
    };
    guard();
    const current = this.store.get(input.parentId, input.requestId);
    if (!current || current.revision !== input.revision)
      throw invalid("Suspended task state changed.");
    const admission = await this.ports.authorize(
      input.parentId,
      validateTaskGraph(current.tasks),
      guard,
    );
    guard();
    admission.assertCanRun();
    const batch = this.store.resumeWaiting({
      ...input,
      authorityKey: admission.key,
      now: this.now(),
      assertCurrent: () => {
        guard();
        admission.assertCanRun();
      },
    });
    input.onResumed(batch);
    this.observed(batch);
    this.wake();
    return batch;
  }

  /** Stop eligibility before AgentManager shutdown. Already admitted native turns retain their owner. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const { batch, task } of this.pending.values()) {
      try {
        const current = this.store
          .get(batch.parentId, batch.requestId)
          ?.tasks.find((item) => item.id === task.id);
        if (current?.phase === "leased") this.update(batch, task, { kind: "defer", delayMs: 0 });
      } catch {
        this.ports.warn();
      }
    }
  }

  /** Native turns retain AgentManager ownership; shutdown never waits on a provider here. */
  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.store.close();
    this.disposed = true;
  }

  wake(): void {
    if (!this.started || this.stopped || this.waking) return;
    this.waking = true;
    queueMicrotask(() => {
      this.waking = false;
      if (this.stopped) return;
      try {
        this.pump();
      } catch {
        this.ports.warn();
      }
    });
  }

  private pump(): void {
    clearTimeout(this.timer);
    const now = this.now();
    for (const pending of this.pending.values()) {
      if (pending.renewAt > now) continue;
      try {
        this.update(pending.batch, pending.task, { kind: "renew", leaseMs: this.leaseMs });
      } catch {
        // Lost/cancelled leases cannot admit another prompt or publish a terminal result.
      }
      pending.renewAt = now + this.leaseMs / 3;
    }
    let after: string | undefined;
    let next = Infinity;
    for (;;) {
      const batches = this.store.list({ activeOnly: true, after });
      if (!batches.length) break;
      for (const batch of batches) {
        let task: QueuedTask | null;
        while (
          (task = this.store.claim(batch.parentId, batch.requestId, this.owner, now, this.leaseMs))
        ) {
          if (this.agents.has(task.agentId)) {
            this.update(batch, task, { kind: "defer", delayMs: 1000 });
            continue;
          }
          this.agents.add(task.agentId);
          this.pending.set(task.lease!.token, {
            batch,
            task,
            renewAt: now + this.leaseMs / 3,
          });
          void this.dispatch(batch, task).catch(() => this.ports.warn());
        }
        const current = this.store.get(batch.parentId, batch.requestId)!;
        for (const value of current.tasks) {
          if (value.lease) next = Math.min(next, value.lease.expiresAt);
          if (value.phase === "queued" && value.availableAt > now)
            next = Math.min(next, value.availableAt);
        }
      }
      after = batches.at(-1)!.id;
    }
    // Agent state wakes must not write another heartbeat or postpone its deadline.
    for (const pending of this.pending.values()) next = Math.min(next, pending.renewAt);
    if (Number.isFinite(next)) {
      this.timer = setTimeout(() => this.wake(), Math.max(1, next - this.now()));
      this.timer.unref?.();
    }
  }

  private update(
    batch: QueuedTaskBatch,
    task: QueuedTask,
    update: Parameters<TaskQueueStore["transition"]>[0]["update"],
  ): QueuedTask {
    const next = this.store.transition({
      parentId: batch.parentId,
      requestId: batch.requestId,
      taskId: task.id,
      token: task.lease!.token,
      now: this.now(),
      update,
    });
    const current = this.store.get(batch.parentId, batch.requestId);
    if (current) this.observed(current);
    return next;
  }

  private assertCurrent(batch: QueuedTaskBatch, task: QueuedTask): void {
    if (this.stopped) throw invalid("The task queue is shutting down.");
    const current = this.store
      .get(batch.parentId, batch.requestId)
      ?.tasks.find((item) => item.id === task.id);
    if (
      !current?.lease ||
      current.lease.token !== task.lease!.token ||
      current.lease.expiresAt <= this.now()
    )
      throw invalid("Task lease is no longer current.");
  }

  private async dispatch(batch: QueuedTaskBatch, task: QueuedTask): Promise<void> {
    let execution: TaskQueueExecution | undefined;
    let admitted = false;
    let initializing = false;
    try {
      execution = await this.ports.prepare(batch, task, () => this.assertCurrent(batch, task), {
        begin: () => {
          this.assertCurrent(batch, task);
          this.update(batch, task, { kind: "initialize" });
          initializing = true;
        },
      });
      const assertCanRun = () => {
        this.assertCurrent(batch, task);
        execution!.assertCanRun();
      };
      assertCanRun();
      const running = this.update(batch, task, { kind: "dispatch" });
      initializing = false;
      admitted = true;
      const current = this.store.get(batch.parentId, batch.requestId)!;
      const result = await execution.run(
        queuedTaskPrompt(current, running),
        running.messageId!,
        assertCanRun,
      );
      this.assertCurrent(batch, task);
      this.update(batch, task, { kind: "finish", ...result });
    } catch (error) {
      try {
        if (initializing && !this.stopped)
          this.update(batch, task, { kind: "initialization_unknown" });
        else if (!admitted && !this.stopped)
          this.update(
            batch,
            task,
            error instanceof TaskQueueBusy || this.stopped
              ? { kind: "defer", delayMs: Math.min(30_000, 250 * 2 ** Math.min(task.attempts, 7)) }
              : { kind: "deny" },
          );
        // An exception after dispatch is uncertain. The lease expires to inspection, never replay.
      } catch {
        this.ports.warn();
      }
    } finally {
      execution?.dispose();
      this.pending.delete(task.lease!.token);
      this.agents.delete(task.agentId);
      this.wake();
    }
  }
}
