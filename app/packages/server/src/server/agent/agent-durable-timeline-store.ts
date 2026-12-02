import { randomUUID } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { AgentTimelineItemPayloadSchema } from "../messages.js";
import type { AgentTimelineItem } from "./agent-sdk-types.js";
import { InMemoryAgentTimelineStore } from "./agent-timeline-store.js";
import type {
  AgentTimelineStore,
  AgentTimelineRow,
  AgentTimelineFetchOptions,
  AgentTimelineFetchResult,
} from "./agent-timeline-store-types.js";

interface Statement {
  get(...values: unknown[]): Record<string, unknown> | undefined;
  all(...values: unknown[]): Record<string, unknown>[];
  iterate(...values: unknown[]): IterableIterator<Record<string, unknown>>;
  run(...values: unknown[]): unknown;
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}
type DatabaseConstructor = new (file: string, options?: { readOnly: boolean }) => Database;
const READ_YIELD_ROWS = 64;
const READ_YIELD_BYTES = 256 * 1024;
const Id = z.string().min(1).max(256);
const Row = z
  .object({
    seq: z.number().int().positive(),
    timestamp: z.string().datetime(),
    item: z.unknown().refine((item) => AgentTimelineItemPayloadSchema.safeParse(item).success),
    turnId: Id.optional(),
    providerMessageId: Id.optional(),
  })
  .strict();
function unavailable(): Error {
  return new Error("AGENT_TIMELINE_STORAGE_UNAVAILABLE");
}
function conflict(): Error {
  return new Error("AGENT_TIMELINE_STORAGE_CONFLICT");
}
function row(value: unknown): AgentTimelineRow {
  try {
    return Row.parse(value) as AgentTimelineRow;
  } catch {
    throw unavailable();
  }
}
function canonicalRow(value: AgentTimelineRow): AgentTimelineRow {
  return row({
    seq: value.seq,
    timestamp: value.timestamp,
    item: value.item,
    ...(value.turnId ? { turnId: value.turnId } : {}),
    ...(value.providerMessageId ? { providerMessageId: value.providerMessageId } : {}),
  });
}
function persistedRow(value: AgentTimelineRow): AgentTimelineRow {
  const validated = canonicalRow(value);
  // Compare the representation SQLite actually retains, including nested optional fields.
  try {
    return row(JSON.parse(JSON.stringify(validated)));
  } catch {
    throw unavailable();
  }
}

/** The existing canonical timeline writer's durable implementation; no native transcript is modified. */
export class AgentDurableTimelineStore implements AgentTimelineStore {
  private readonly database: Database;
  private readonly readers = new Set<Database>();
  private snapshotReadTail?: Promise<void>;
  private closed = false;
  constructor(private readonly file: string) {
    let database: Database | undefined;
    try {
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      try {
        closeSync(openSync(file, "wx", 0o600));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) throw unavailable();
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
        DatabaseSync: DatabaseConstructor;
      };
      database = new DatabaseSync(file);
      const version = database.prepare("PRAGMA user_version").get()?.user_version;
      if (version !== 0 && version !== 1) throw unavailable();
      if (
        version === 0 &&
        database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().length
      )
        throw unavailable();
      // WAL+NORMAL keeps a process crash safe: committed frames are in the WAL and recovered
      // on open. It removes the per-commit fsync; an OS/power loss may lose the last few
      // committed rows (never a corrupt database). The durable timeline is a canonical
      // mirror; provider-native transcripts remain the fallback source for that window.
      database.exec(
        "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;",
      );
      if (
        database.prepare("PRAGMA journal_mode").get()?.journal_mode !== "wal" ||
        database.prepare("PRAGMA synchronous").get()?.synchronous !== 1
      )
        throw unavailable();
      this.database = database;
      if (version === 0)
        this.transaction(() =>
          this.database
            .exec(`CREATE TABLE agent_epochs(agent_id TEXT PRIMARY KEY,epoch TEXT NOT NULL);
        CREATE TABLE agent_rows(agent_id TEXT NOT NULL,seq INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(agent_id,seq)); PRAGMA user_version=1;`),
        );
      this.database.prepare("SELECT agent_id,epoch FROM agent_epochs LIMIT 1").get();
      this.database.prepare("SELECT agent_id,seq,body FROM agent_rows LIMIT 1").get();
    } catch {
      try {
        database?.close();
      } catch {}
      throw unavailable();
    }
  }
  private transaction<T>(operation: () => T): T {
    if (this.closed) throw unavailable();
    let began = false;
    try {
      this.database.exec("BEGIN IMMEDIATE");
      began = true;
      const value = operation();
      this.database.exec("COMMIT");
      return value;
    } catch (error) {
      try {
        if (began) this.database.exec("ROLLBACK");
      } catch {
        throw unavailable();
      }
      throw error;
    }
  }
  private epoch(agentId: string): string | null {
    Id.parse(agentId);
    if (this.closed) throw unavailable();
    const entry = this.database
      .prepare("SELECT epoch FROM agent_epochs WHERE agent_id=?")
      .get(agentId);
    return entry ? Id.parse(entry.epoch) : null;
  }
  private ensureEpoch(agentId: string, proposed: string = randomUUID()): string {
    const existing = this.epoch(agentId);
    if (existing) return existing;
    Id.parse(proposed);
    this.database
      .prepare("INSERT INTO agent_epochs(agent_id,epoch) VALUES(?,?)")
      .run(agentId, proposed);
    return proposed;
  }
  async getCommittedEpoch(agentId: string): Promise<string | null> {
    return this.epoch(agentId);
  }
  async ensureCommittedEpoch(agentId: string, proposedEpoch: string): Promise<string> {
    return this.transaction(() => this.ensureEpoch(agentId, proposedEpoch));
  }
  async setCommittedEpoch(agentId: string, epoch: string): Promise<void> {
    this.transaction(() => {
      Id.parse(epoch);
      const old = this.epoch(agentId);
      if (
        old &&
        old !== epoch &&
        this.database.prepare("SELECT 1 FROM agent_rows WHERE agent_id=? LIMIT 1").get(agentId)
      )
        throw conflict();
      this.database
        .prepare(
          "INSERT INTO agent_epochs(agent_id,epoch) VALUES(?,?) ON CONFLICT(agent_id) DO UPDATE SET epoch=excluded.epoch",
        )
        .run(agentId, epoch);
    });
  }
  private decode(entry: Record<string, unknown>): AgentTimelineRow {
    try {
      const value = row(JSON.parse(String(entry.body)));
      if (value.seq !== entry.seq) throw unavailable();
      return value;
    } catch {
      throw unavailable();
    }
  }
  async getCommittedRows(agentId: string): Promise<AgentTimelineRow[]> {
    if (!this.epoch(agentId)) return [];
    return (await this.getCommittedSnapshot(agentId)).rows;
  }
  async getCommittedSnapshot(
    agentId: string,
  ): Promise<{ epoch: string; rows: AgentTimelineRow[]; nextSeq: number }> {
    // Yielding must not let concurrent requests decode several full histories at once.
    const read = this.snapshotReadTail
      ? this.snapshotReadTail.then(() => this.readCommittedSnapshot(agentId))
      : this.readCommittedSnapshot(agentId);
    const settled = read.then(
      () => undefined,
      () => undefined,
    );
    this.snapshotReadTail = settled;
    void settled.then(() => {
      if (this.snapshotReadTail === settled) this.snapshotReadTail = undefined;
      return undefined;
    });
    return read;
  }
  private async readCommittedSnapshot(
    agentId: string,
  ): Promise<{ epoch: string; rows: AgentTimelineRow[]; nextSeq: number }> {
    if (!this.epoch(agentId)) this.transaction(() => this.ensureEpoch(agentId));
    // A dedicated WAL reader keeps one consistent epoch/row snapshot while yielding.
    // Never hold a transaction on the shared writer across an await.
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
      DatabaseSync: DatabaseConstructor;
    };
    const reader = new DatabaseSync(this.file, { readOnly: true });
    this.readers.add(reader);
    try {
      reader.exec("BEGIN");
      const epoch = Id.parse(
        reader.prepare("SELECT epoch FROM agent_epochs WHERE agent_id=?").get(agentId)?.epoch,
      );
      const rows: AgentTimelineRow[] = [];
      let batchRows = 0;
      let batchBytes = 0;
      for (const entry of reader
        .prepare("SELECT seq,body FROM agent_rows WHERE agent_id=? ORDER BY seq")
        .iterate(agentId)) {
        rows.push(this.decode(entry));
        batchRows++;
        batchBytes += String(entry.body).length * 2;
        if (batchRows >= READ_YIELD_ROWS || batchBytes >= READ_YIELD_BYTES) {
          await setImmediate();
          if (this.closed) throw unavailable();
          batchRows = 0;
          batchBytes = 0;
        }
      }
      return { epoch, rows, nextSeq: (rows.at(-1)?.seq ?? 0) + 1 };
    } finally {
      // Closing also rolls back the read transaction and releases its WAL snapshot.
      if (this.readers.delete(reader)) reader.close();
    }
  }
  async getLatestCommittedSeq(agentId: string): Promise<number> {
    this.epoch(agentId);
    return Number(
      this.database.prepare("SELECT MAX(seq) AS seq FROM agent_rows WHERE agent_id=?").get(agentId)
        ?.seq ?? 0,
    );
  }
  private insert(agentId: string, value: AgentTimelineRow): void {
    const body = JSON.stringify(canonicalRow(value));
    const old = this.database
      .prepare("SELECT body FROM agent_rows WHERE agent_id=? AND seq=?")
      .get(agentId, value.seq);
    if (old) {
      if (!isDeepStrictEqual(JSON.parse(String(old.body)), JSON.parse(body))) throw conflict();
      return;
    }
    this.database
      .prepare("INSERT INTO agent_rows(agent_id,seq,body) VALUES(?,?,?)")
      .run(agentId, value.seq, body);
  }
  async bulkInsert(agentId: string, rows: readonly AgentTimelineRow[]): Promise<void> {
    this.transaction(() => {
      this.ensureEpoch(agentId);
      for (const value of rows) this.insert(agentId, value);
    });
  }
  async appendCommitted(
    agentId: string,
    item: AgentTimelineItem,
    options?: { timestamp?: string; turnId?: string },
  ): Promise<AgentTimelineRow> {
    return this.transaction(() => {
      this.ensureEpoch(agentId);
      const seq =
        Number(
          this.database
            .prepare("SELECT MAX(seq) AS seq FROM agent_rows WHERE agent_id=?")
            .get(agentId)?.seq ?? 0,
        ) + 1;
      const value = row({
        seq,
        timestamp: options?.timestamp ?? new Date().toISOString(),
        item,
        ...(options?.turnId ? { turnId: options.turnId } : {}),
      });
      this.insert(agentId, value);
      return value;
    });
  }
  async updateCommittedRow(agentId: string, input: AgentTimelineRow): Promise<void> {
    this.transaction(() => {
      this.epoch(agentId);
      const value = persistedRow(input);
      const entry = this.database
        .prepare("SELECT body FROM agent_rows WHERE agent_id=? AND seq=?")
        .get(agentId, value.seq);
      if (!entry) throw conflict();
      const old = row(JSON.parse(String(entry.body)));
      const oldItem = { ...old.item };
      const nextItem = { ...value.item };
      if (oldItem.type === "user_message" && nextItem.type === "user_message") {
        delete oldItem.messageId;
        delete nextItem.messageId;
      }
      if (
        !isDeepStrictEqual(oldItem, nextItem) ||
        old.timestamp !== value.timestamp ||
        (old.turnId && value.turnId && old.turnId !== value.turnId) ||
        (old.providerMessageId &&
          value.providerMessageId &&
          old.providerMessageId !== value.providerMessageId)
      )
        throw conflict();
      // An out-of-date enrichment may omit IDs another enrichment already supplied.
      // Merge under BEGIN IMMEDIATE so retries cannot erase committed identity.
      const merged = {
        ...old,
        ...value,
        ...(old.turnId ? { turnId: old.turnId } : {}),
        ...(old.providerMessageId ? { providerMessageId: old.providerMessageId } : {}),
      };
      if (old.item.type === "user_message" && merged.item.type === "user_message") {
        if (old.item.messageId && !merged.item.messageId)
          merged.item = { ...merged.item, messageId: old.item.messageId };
      }
      if (isDeepStrictEqual(old, merged)) return;
      this.database
        .prepare("UPDATE agent_rows SET body=? WHERE agent_id=? AND seq=?")
        .run(JSON.stringify(merged), agentId, value.seq);
    });
  }
  async replaceCommitted(
    agentId: string,
    snapshot: { epoch: string; rows: readonly AgentTimelineRow[] },
  ): Promise<void> {
    this.transaction(() => {
      Id.parse(snapshot.epoch);
      const old = this.epoch(agentId);
      if (old === snapshot.epoch) throw conflict();
      this.database.prepare("DELETE FROM agent_rows WHERE agent_id=?").run(agentId);
      this.database
        .prepare(
          "INSERT INTO agent_epochs(agent_id,epoch) VALUES(?,?) ON CONFLICT(agent_id) DO UPDATE SET epoch=excluded.epoch",
        )
        .run(agentId, snapshot.epoch);
      for (const value of snapshot.rows) this.insert(agentId, value);
    });
  }
  async deleteAgent(agentId: string): Promise<void> {
    await this.replaceCommitted(agentId, { epoch: randomUUID(), rows: [] });
  }
  async fetchCommitted(
    agentId: string,
    options?: AgentTimelineFetchOptions,
  ): Promise<AgentTimelineFetchResult> {
    const snapshot = await this.getCommittedSnapshot(agentId);
    const memory = new InMemoryAgentTimelineStore();
    memory.initialize(agentId, snapshot);
    return memory.fetch(agentId, options);
  }
  async getLastItem(agentId: string): Promise<AgentTimelineItem | null> {
    this.epoch(agentId);
    const entry = this.database
      .prepare("SELECT seq,body FROM agent_rows WHERE agent_id=? ORDER BY seq DESC LIMIT 1")
      .get(agentId);
    return entry ? this.decode(entry).item : null;
  }
  async getLastAssistantMessage(agentId: string): Promise<string | null> {
    this.epoch(agentId);
    // Reverse primary-key scan: decode only until the newest assistant row. The previous
    // implementation parsed the whole canonical history for every completed turn.
    for (const entry of this.database
      .prepare("SELECT seq,body FROM agent_rows WHERE agent_id=? ORDER BY seq DESC")
      .iterate(agentId)) {
      const item = this.decode(entry).item;
      if (item.type === "assistant_message") return item.text;
    }
    return null;
  }
  close(): void {
    if (!this.closed) {
      this.closed = true;
      for (const reader of this.readers) reader.close();
      this.readers.clear();
      this.database.close();
    }
  }
}
export function createAgentDurableTimelineStore(file: string): AgentDurableTimelineStore {
  return new AgentDurableTimelineStore(file);
}
