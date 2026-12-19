// SQLite store for blind rooms mailbox (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/mailbox/src/store.mjs (MIT, Copyright (c) 2026 Hermes Conduit).
import { createRequire } from "node:module";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import { inboxIdFor } from "./auth.js";
import type { MailboxLimits } from "./limits.js";

export class MailboxServerError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = "MailboxServerError";
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS inboxes (
  id TEXT PRIMARY KEY,
  key BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  last_seq INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS senders (
  inbox TEXT NOT NULL REFERENCES inboxes (id),
  sender TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_sent_at INTEGER,
  PRIMARY KEY (inbox, sender),
  UNIQUE (inbox, token_hash)
);
CREATE TABLE IF NOT EXISTS envelopes (
  inbox TEXT NOT NULL,
  seq INTEGER NOT NULL,
  sender TEXT NOT NULL,
  idempotency_key TEXT,
  received_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  size INTEGER NOT NULL,
  body BLOB NOT NULL,
  PRIMARY KEY (inbox, seq),
  FOREIGN KEY (inbox, sender) REFERENCES senders (inbox, sender)
);
CREATE INDEX IF NOT EXISTS inboxes_by_last_seen ON inboxes (last_seen_at);
CREATE INDEX IF NOT EXISTS envelopes_by_sender ON envelopes (inbox, sender);
CREATE INDEX IF NOT EXISTS envelopes_by_expiry ON envelopes (expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS envelopes_by_idempotency_key
  ON envelopes (inbox, sender, idempotency_key) WHERE idempotency_key IS NOT NULL;
`;

const SCHEMA_VERSION = 1;
const DAY_SECONDS = 86_400;
export const MAX_PAGE_BYTES = 1_048_576;

export interface StoredEnvelope {
  seq: number;
  sender: string;
  received_at: number;
  body: Buffer;
}

export class MailboxStore {
  private readonly statements = new Map<string, StatementSync>();
  private readonly db: DatabaseSync;
  private readonly now: () => number;
  private totalBytes = 0;
  private pendingBytes: number | undefined;

  constructor(
    dbPath: string,
    private readonly limits: MailboxLimits,
    options: { now?: () => number } = {},
  ) {
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    // Loaded on use: the test bundler cannot resolve node:sqlite as a static import.
    const sqlite = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
    this.db = new sqlite.DatabaseSync(dbPath);
    this.db.exec(
      "PRAGMA auto_vacuum = INCREMENTAL; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;",
    );
    try {
      this.transaction(() => this.createSchema());
    } catch (error) {
      this.db.close();
      throw error;
    }
    if (Number((this.get("PRAGMA auto_vacuum") as { auto_vacuum: number }).auto_vacuum) !== 2) {
      try {
        this.db.exec("PRAGMA auto_vacuum = INCREMENTAL; VACUUM;");
      } catch (error) {
        if (!/database or disk is full/i.test(String((error as Error)?.message ?? ""))) {
          this.db.close();
          throw error;
        }
      }
    }
    const row = this.get("SELECT COALESCE(SUM(size), 0) AS bytes FROM envelopes") as {
      bytes: number;
    };
    this.totalBytes = Number(row.bytes);
  }

  close(): void {
    this.db.close();
  }

  register(key: Uint8Array): { inbox: string; created: boolean } {
    const inbox = inboxIdFor(key);
    const now = this.now();
    if (this.get("SELECT 1 AS found FROM inboxes WHERE id = ?", inbox)) {
      this.touch(inbox);
      return { inbox, created: false };
    }
    const countRow = this.get("SELECT COUNT(*) AS count FROM inboxes") as { count: number };
    if (Number(countRow.count) >= this.limits.maxInboxes) {
      throw new MailboxServerError("mailbox_full", 507);
    }
    this.run(
      "INSERT INTO inboxes (id, key, created_at, last_seen_at, last_seq) VALUES (?, ?, ?, ?, ?)",
      inbox,
      key,
      now,
      now,
      now * 1000,
    );
    return { inbox, created: true };
  }

  inboxKey(inbox: string): Buffer | undefined {
    const row = this.get("SELECT key FROM inboxes WHERE id = ?", inbox) as
      | { key: Uint8Array }
      | undefined;
    return row ? Buffer.from(row.key) : undefined;
  }

  touch(inbox: string): void {
    this.run("UPDATE inboxes SET last_seen_at = ? WHERE id = ?", this.now(), inbox);
  }

  inboxStatus(inbox: string): { pending: number; pending_bytes: number; senders: number } {
    const pending = this.get(
      "SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM envelopes WHERE inbox = ? AND expires_at > ?",
      inbox,
      this.now(),
    ) as { count: number; bytes: number };
    const senders = this.get("SELECT COUNT(*) AS count FROM senders WHERE inbox = ?", inbox) as {
      count: number;
    };
    return {
      pending: Number(pending.count),
      pending_bytes: Number(pending.bytes),
      senders: Number(senders.count),
    };
  }

  deleteInbox(inbox: string): boolean {
    return this.transaction(() => {
      this.release(
        this.all("DELETE FROM envelopes WHERE inbox = ? RETURNING size", inbox) as Array<{
          size: number;
        }>,
      );
      this.run("DELETE FROM senders WHERE inbox = ?", inbox);
      return Number(this.run("DELETE FROM inboxes WHERE id = ?", inbox).changes) > 0;
    });
  }

  putSender(inbox: string, sender: string, hash: string): void {
    const holder = this.get(
      "SELECT sender FROM senders WHERE inbox = ? AND token_hash = ?",
      inbox,
      hash,
    ) as { sender: string } | undefined;
    if (holder && holder.sender !== sender) throw new MailboxServerError("token_in_use", 409);
    const exists = this.get(
      "SELECT 1 AS found FROM senders WHERE inbox = ? AND sender = ?",
      inbox,
      sender,
    );
    const countRow = this.get("SELECT COUNT(*) AS count FROM senders WHERE inbox = ?", inbox) as {
      count: number;
    };
    if (!exists && Number(countRow.count) >= this.limits.maxSendersPerInbox) {
      throw new MailboxServerError("too_many_senders", 409);
    }
    this.run(
      `INSERT INTO senders (inbox, sender, token_hash, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (inbox, sender) DO UPDATE SET token_hash = excluded.token_hash`,
      inbox,
      sender,
      hash,
      this.now(),
    );
  }

  deleteSender(inbox: string, sender: string): boolean {
    return this.transaction(() => {
      this.release(
        this.all(
          "DELETE FROM envelopes WHERE inbox = ? AND sender = ? RETURNING size",
          inbox,
          sender,
        ) as Array<{ size: number }>,
      );
      return (
        Number(
          this.run("DELETE FROM senders WHERE inbox = ? AND sender = ?", inbox, sender).changes,
        ) > 0
      );
    });
  }

  listSenders(
    inbox: string,
  ): Array<{ sender: string; pending: number; last_sent_at: number | null }> {
    const rows = this.all(
      `SELECT s.sender, s.last_sent_at,
        (SELECT COUNT(*) FROM envelopes e WHERE e.inbox = s.inbox AND e.sender = s.sender AND e.expires_at > ?) AS pending
      FROM senders s WHERE s.inbox = ? ORDER BY s.sender`,
      this.now(),
      inbox,
    ) as Array<{ sender: string; last_sent_at: number | null; pending: number }>;
    return rows.map((row) => ({
      sender: row.sender,
      pending: Number(row.pending),
      last_sent_at: row.last_sent_at === null ? null : Number(row.last_sent_at),
    }));
  }

  senderFor(inbox: string, hash: string): string | undefined {
    const row = this.get(
      "SELECT sender FROM senders WHERE inbox = ? AND token_hash = ?",
      inbox,
      hash,
    ) as { sender: string } | undefined;
    return row?.sender;
  }

  put(
    inbox: string,
    sender: string,
    body: Uint8Array,
    idempotencyKey: string | null = null,
  ): { seq: number; expires_at: number; duplicate: boolean } {
    const size = body.length;
    if (size === 0) throw new MailboxServerError("empty_envelope", 400);
    if (size > this.limits.maxEnvelopeBytes)
      throw new MailboxServerError("envelope_too_large", 413);
    const now = this.now();
    return this.transaction(() => {
      if (idempotencyKey !== null) {
        const earlier = this.get(
          "SELECT seq, expires_at FROM envelopes WHERE inbox = ? AND sender = ? AND idempotency_key = ?",
          inbox,
          sender,
          idempotencyKey,
        ) as { seq: number; expires_at: number } | undefined;
        if (earlier && Number(earlier.expires_at) > now) {
          return {
            seq: Number(earlier.seq),
            expires_at: Number(earlier.expires_at),
            duplicate: true,
          };
        }
        if (earlier) {
          this.release(
            this.all(
              "DELETE FROM envelopes WHERE inbox = ? AND seq = ? RETURNING size",
              inbox,
              earlier.seq,
            ) as Array<{
              size: number;
            }>,
          );
        }
      }
      const held = this.get(
        "SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM envelopes WHERE inbox = ? AND expires_at > ?",
        inbox,
        now,
      ) as { count: number; bytes: number };
      if (
        Number(held.count) >= this.limits.maxPendingPerInbox ||
        Number(held.bytes) + size > this.limits.maxPendingBytesPerInbox
      ) {
        throw new MailboxServerError("inbox_full", 429);
      }
      const backlog = this.get(
        "SELECT COUNT(*) AS count FROM envelopes WHERE inbox = ? AND sender = ? AND expires_at > ?",
        inbox,
        sender,
        now,
      ) as { count: number };
      if (Number(backlog.count) >= this.limits.maxPendingPerSender) {
        throw new MailboxServerError("sender_backlog", 429);
      }
      if (this.totalBytes + (this.pendingBytes ?? 0) + size > this.limits.maxTotalBytes) {
        throw new MailboxServerError("mailbox_full", 507);
      }
      const expiresAt = now + this.limits.ttlSeconds;
      const { seq } = this.get(
        "UPDATE inboxes SET last_seq = last_seq + 1 WHERE id = ? RETURNING last_seq AS seq",
        inbox,
      ) as { seq: number };
      this.run(
        `INSERT INTO envelopes (inbox, seq, sender, idempotency_key, received_at, expires_at, size, body)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        inbox,
        seq,
        sender,
        idempotencyKey,
        now,
        expiresAt,
        size,
        body,
      );
      this.run(
        "UPDATE senders SET last_sent_at = ? WHERE inbox = ? AND sender = ?",
        now,
        inbox,
        sender,
      );
      this.pendingBytes = (this.pendingBytes ?? 0) + size;
      return { seq: Number(seq), expires_at: expiresAt, duplicate: false };
    });
  }

  list(
    inbox: string,
    options: { after?: number; limit?: number; maxBytes?: number } = {},
  ): StoredEnvelope[] {
    const after = options.after ?? 0;
    const limit = options.limit ?? 50;
    const maxBytes = options.maxBytes ?? MAX_PAGE_BYTES;
    const page: StoredEnvelope[] = [];
    let bytes = 0;
    for (const row of this.statement(
      `SELECT seq, sender, received_at, body FROM envelopes
       WHERE inbox = ? AND seq > ? AND expires_at > ? ORDER BY seq LIMIT ?`,
    ).iterate(inbox, after, this.now(), limit) as Iterable<{
      seq: number;
      sender: string;
      received_at: number;
      body: Uint8Array;
    }>) {
      if (page.length > 0 && bytes + row.body.length > maxBytes) break;
      bytes += row.body.length;
      page.push({
        seq: Number(row.seq),
        sender: row.sender,
        received_at: Number(row.received_at),
        body: Buffer.from(row.body),
      });
    }
    return page;
  }

  ack(inbox: string, options: { through?: number; seqs?: number[] } = {}): number {
    return this.transaction(() => {
      const removed: Array<{ size: number }> =
        options.through === undefined
          ? []
          : (this.all(
              "DELETE FROM envelopes WHERE inbox = ? AND seq <= ? RETURNING size",
              inbox,
              options.through,
            ) as Array<{ size: number }>);
      for (const seq of options.seqs ?? []) {
        removed.push(
          ...(this.all(
            "DELETE FROM envelopes WHERE inbox = ? AND seq = ? RETURNING size",
            inbox,
            seq,
          ) as Array<{
            size: number;
          }>),
        );
      }
      this.release(removed);
      return removed.length;
    });
  }

  prune(): { envelopes: number; inboxes: number } {
    const now = this.now();
    const idleSince = now - this.limits.inboxIdleDays * DAY_SECONDS;
    const idle = "inbox IN (SELECT id FROM inboxes WHERE last_seen_at <= ?)";
    const pruned = this.transaction(() => {
      const envelopes = this.drop("expires_at <= ?", now) + this.drop(idle, idleSince);
      this.run(`DELETE FROM senders WHERE ${idle}`, idleSince);
      const inboxes = Number(
        this.run("DELETE FROM inboxes WHERE last_seen_at <= ?", idleSince).changes,
      );
      return { envelopes, inboxes };
    });
    this.db.exec("PRAGMA incremental_vacuum(1024);");
    return pruned;
  }

  private createSchema(): void {
    const version = Number(
      (this.get("PRAGMA user_version") as { user_version: number }).user_version,
    );
    if (version > SCHEMA_VERSION) {
      throw new Error(
        `DATA_PATH holds a database from a newer mailbox (schema ${version}, this one knows ${SCHEMA_VERSION}): run that version.`,
      );
    }
    if (
      version === 0 &&
      this.get("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'inboxes'")
    ) {
      throw new Error("DATA_PATH holds tables with no schema version.");
    }
    if (version === 0) {
      this.db.exec(SCHEMA);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    }
  }

  private drop(where: string, ...params: Array<string | number>): number {
    const rows = this.all(
      `DELETE FROM envelopes WHERE ${where} RETURNING size`,
      ...params,
    ) as Array<{
      size: number;
    }>;
    this.release(rows);
    return rows.length;
  }

  private release(rows: Array<{ size: number }>): void {
    let freed = 0;
    for (const row of rows) freed += Number(row.size);
    this.pendingBytes = (this.pendingBytes ?? 0) - freed;
  }

  private statement(sql: string): StatementSync {
    let stmt = this.statements.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.statements.set(sql, stmt);
    }
    return stmt;
  }

  private get(sql: string, ...params: Array<string | number | Uint8Array | null>) {
    return this.statement(sql).get(...params);
  }

  private all(sql: string, ...params: Array<string | number | Uint8Array | null>) {
    return this.statement(sql).all(...params);
  }

  private run(sql: string, ...params: Array<string | number | Uint8Array | null>) {
    return this.statement(sql).run(...params);
  }

  private transaction<T>(fn: () => T): T {
    this.pendingBytes = 0;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      this.db.exec("COMMIT");
      this.totalBytes = Math.max(0, this.totalBytes + this.pendingBytes);
      return value;
    } catch (error) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw error;
    } finally {
      this.pendingBytes = undefined;
    }
  }
}
