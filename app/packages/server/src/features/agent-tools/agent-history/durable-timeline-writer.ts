// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { setImmediate as yieldToIo } from "node:timers/promises";
import type { Logger } from "pino";
import type {
  AgentTimelineRow,
  AgentTimelineStore,
} from "../../../server/agent/agent-timeline-store-types.js";
// Moved verbatim from server/agent/agent-manager.ts: the
// per-agent queue that commits canonical timeline rows off the stream/RPC stack.

export type DurableTimelineWriteJob =
  | { kind: "insert"; rows: readonly AgentTimelineRow[] }
  | { kind: "update"; row: AgentTimelineRow };
export type DurableTimelineFailure = "conflict" | "storage";

/** The narrow view of `AgentManager` the writer needs; state is read live on every call. */
export interface DurableTimelineWriterHost {
  readonly durableTimelineStore: AgentTimelineStore | undefined;
  readonly durableTimelineWrites: Map<string, Set<Promise<void>>>;
  readonly durableTimelineWriteFailures: Map<string, DurableTimelineFailure>;
  readonly logger: Logger;
  trackBackgroundTask(task: Promise<void>): void;
}

export class DurableTimelineWriter {
  private readonly durableTimelineQueues = new Map<string, DurableTimelineWriteJob[]>();
  private readonly durableTimelineFlushes = new Map<string, Promise<void>>();

  constructor(private readonly host: DurableTimelineWriterHost) {}

  enqueueDurableTimelineAppend(agentId: string, row: AgentTimelineRow): void {
    this.enqueueDurableTimelineWrite(agentId, { kind: "insert", rows: [row] });
  }

  enqueueDurableTimelineBulkInsert(agentId: string, rows: readonly AgentTimelineRow[]): void {
    if (rows.length === 0) return;
    this.enqueueDurableTimelineWrite(agentId, { kind: "insert", rows: [...rows] });
  }

  enqueueDurableTimelineUpdate(agentId: string, row: AgentTimelineRow): void {
    this.enqueueDurableTimelineWrite(agentId, { kind: "update", row });
  }

  /**
   * Queue canonical writes for one agent in call order and commit them off the stream/RPC
   * stack. A row burst becomes one transaction; the tracked flush keeps receipt, eviction
   * and shutdown barriers exact.
   */
  enqueueDurableTimelineWrite(agentId: string, job: DurableTimelineWriteJob): void {
    if (!this.host.durableTimelineStore) return;
    const queue = this.durableTimelineQueues.get(agentId) ?? [];
    queue.push(job);
    this.durableTimelineQueues.set(agentId, queue);
    this.startDurableTimelineFlush(agentId);
  }

  startDurableTimelineFlush(agentId: string): void {
    if (!this.host.durableTimelineStore || this.durableTimelineFlushes.has(agentId)) return;
    const flush = yieldToIo()
      .then(() => this.flushDurableTimelineQueue(agentId))
      .catch((err) => {
        this.recordDurableTimelineFailure(agentId, err);
        this.host.logger.error({ err, agentId }, "Failed to flush durable timeline writes");
      });
    this.durableTimelineFlushes.set(agentId, flush);
    this.trackDurableTimelineWrite(agentId, flush);
    void flush.finally(() => {
      if (this.durableTimelineFlushes.get(agentId) !== flush) return;
      this.durableTimelineFlushes.delete(agentId);
      if (this.durableTimelineQueues.get(agentId)?.length) this.startDurableTimelineFlush(agentId);
      else this.durableTimelineQueues.delete(agentId);
    });
  }

  async flushDurableTimelineQueue(agentId: string): Promise<void> {
    const store = this.host.durableTimelineStore;
    if (!store) return;
    const jobs = this.durableTimelineQueues.get(agentId)?.splice(0) ?? [];
    if (!jobs.length) {
      this.durableTimelineQueues.delete(agentId);
      return;
    }
    // Bounded to the jobs queued for this flush; a continuously streaming agent gets a
    // later flush instead of keeping this promise (and its receipt barriers) unsettled.
    for (let index = 0; index < jobs.length; ) {
      const job = jobs[index];
      if (job.kind === "update") {
        index++;
        await this.writeDurableTimelineUpdate(store, agentId, job.row);
        continue;
      }
      const rows = [...job.rows];
      index++;
      while (index < jobs.length) {
        const next = jobs[index];
        if (next.kind !== "insert") break;
        rows.push(...next.rows);
        index++;
      }
      await this.writeDurableTimelineRows(store, agentId, rows);
    }
  }

  async writeDurableTimelineRows(
    store: AgentTimelineStore,
    agentId: string,
    rows: readonly AgentTimelineRow[],
  ): Promise<void> {
    try {
      await store.bulkInsert(agentId, rows);
      this.clearDurableTimelineConflict(agentId);
    } catch (err) {
      this.recordDurableTimelineFailure(agentId, err);
      this.host.logger.error(
        { err, agentId, rowCount: rows.length },
        "Failed to append timeline rows to durable store",
      );
      // A batch is atomic. Retry its rows separately so one bad row cannot suppress the rest.
      if (rows.length === 1) return;
      for (const row of rows) {
        try {
          await store.bulkInsert(agentId, [row]);
          this.clearDurableTimelineConflict(agentId);
        } catch (rowError) {
          this.recordDurableTimelineFailure(agentId, rowError);
          this.host.logger.error(
            { err: rowError, agentId, seq: row.seq, itemType: row.item.type },
            "Failed to append timeline row to durable store",
          );
        }
      }
    }
  }

  async writeDurableTimelineUpdate(
    store: AgentTimelineStore,
    agentId: string,
    row: AgentTimelineRow,
  ): Promise<void> {
    try {
      await store.updateCommittedRow(agentId, row);
      this.clearDurableTimelineConflict(agentId);
    } catch (err) {
      this.recordDurableTimelineFailure(agentId, err);
      this.host.logger.error(
        { err, agentId, seq: row.seq, itemType: row.item.type },
        "Failed to enrich durable timeline row",
      );
    }
  }

  recordDurableTimelineFailure(agentId: string, error: unknown): void {
    // A true storage failure outranks a merge conflict and stays latched until explicit
    // replacement/deletion. Conflicts clear once this agent's canonical write set matches.
    if (this.host.durableTimelineWriteFailures.get(agentId) === "storage") return;
    const conflict =
      error instanceof Error && error.message.includes("AGENT_TIMELINE_STORAGE_CONFLICT");
    this.host.durableTimelineWriteFailures.set(agentId, conflict ? "conflict" : "storage");
  }

  clearDurableTimelineConflict(agentId: string): void {
    if (this.host.durableTimelineWriteFailures.get(agentId) === "conflict")
      this.host.durableTimelineWriteFailures.delete(agentId);
  }

  hasDurableTimelineStorageFailure(agentId: string): boolean {
    return this.host.durableTimelineWriteFailures.get(agentId) === "storage";
  }

  trackDurableTimelineWrite(agentId: string, task: Promise<void>): void {
    const writes = this.host.durableTimelineWrites.get(agentId) ?? new Set<Promise<void>>();
    writes.add(task);
    this.host.durableTimelineWrites.set(agentId, writes);
    void task.then(() => {
      writes.delete(task);
      if (!writes.size) this.host.durableTimelineWrites.delete(agentId);
      return undefined;
    });
    this.host.trackBackgroundTask(task);
  }
}
