import { lstat, mkdir, open as openFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

interface Statement {
  get(...values: unknown[]): Record<string, unknown> | undefined;
  all(...values: unknown[]): Record<string, unknown>[];
  run(...values: unknown[]): { lastInsertRowid: number | bigint };
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}

export interface IndexScope {
  agentId: string;
  /** Empty for the chat itself. */
  subagentId: string;
}
export interface IndexedMessage {
  seq: number;
  role: "user" | "assistant";
  /** Milliseconds since the epoch. */
  time: number;
  text: string;
}
export interface MessageHit extends IndexScope, IndexedMessage {
  id: number;
  /** FTS5 bm25; lower is better. */
  rank: number;
}

const SCHEMA_VERSION = 1;
const SCHEMA = `
CREATE TABLE scopes (
  agent_id TEXT NOT NULL, subagent_id TEXT NOT NULL, signature TEXT NOT NULL,
  PRIMARY KEY (agent_id, subagent_id));
CREATE TABLE messages (
  id INTEGER PRIMARY KEY, agent_id TEXT NOT NULL, subagent_id TEXT NOT NULL,
  seq INTEGER NOT NULL, role TEXT NOT NULL, time INTEGER NOT NULL, text TEXT NOT NULL);
CREATE INDEX messages_scope ON messages (agent_id, subagent_id, seq);
CREATE INDEX messages_time ON messages (time);
CREATE VIRTUAL TABLE messages_fts USING fts5(
  text, content='messages', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER messages_insert AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts(rowid, text) VALUES (new.id, new.text);
END;
CREATE TRIGGER messages_delete AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts(messages_fts, rowid, text) VALUES ('delete', old.id, old.text);
END;
`;

/**
 * A disposable full-text copy of saved chat messages. The timeline stays authoritative: a file
 * that is damaged or from another version is deleted and built again. It grants no access; every
 * query names the chats the caller was already authorized for.
 */
export class TranscriptIndex {
  private constructor(private readonly db: Database) {}

  static async open(file: string): Promise<TranscriptIndex> {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    try {
      return new TranscriptIndex(await openDatabase(file));
    } catch {
      await rm(file, { force: true });
      return new TranscriptIndex(await openDatabase(file));
    }
  }

  signature(scope: IndexScope): string | null {
    const row = this.db
      .prepare("SELECT signature FROM scopes WHERE agent_id = ? AND subagent_id = ?")
      .get(scope.agentId, scope.subagentId);
    return row ? String(row.signature) : null;
  }

  replace(scope: IndexScope, signature: string, messages: readonly IndexedMessage[]): void {
    this.transaction(() => {
      this.purge(scope.agentId, scope.subagentId);
      const insert = this.db.prepare(
        "INSERT INTO messages (agent_id, subagent_id, seq, role, time, text) VALUES (?, ?, ?, ?, ?, ?)",
      );
      for (const message of messages)
        insert.run(
          scope.agentId,
          scope.subagentId,
          message.seq,
          message.role,
          message.time,
          message.text,
        );
      this.db
        .prepare("INSERT INTO scopes VALUES (?, ?, ?)")
        .run(scope.agentId, scope.subagentId, signature);
    });
  }

  /** Forgets chats that no longer exist. */
  retain(agentIds: ReadonlySet<string>): void {
    const gone = this.db
      .prepare("SELECT DISTINCT agent_id FROM scopes")
      .all()
      .map((row) => String(row.agent_id))
      .filter((id) => !agentIds.has(id));
    if (!gone.length) return;
    this.transaction(() => {
      for (const agentId of gone) {
        this.db.prepare("DELETE FROM messages WHERE agent_id = ?").run(agentId);
        this.db.prepare("DELETE FROM scopes WHERE agent_id = ?").run(agentId);
      }
    });
  }

  /** Messages matching one FTS5 expression, best first, within the given scopes. */
  match(
    expression: string,
    scopes: readonly IndexScope[],
    time: { since: number; until: number },
  ): MessageHit[] {
    this.select(scopes);
    return this.db
      .prepare(
        "SELECT m.id, m.agent_id, m.subagent_id, m.seq, m.role, m.time, m.text, bm25(messages_fts) AS rank " +
          "FROM messages_fts JOIN messages m ON m.id = messages_fts.rowid " +
          "JOIN temp.selected s ON s.agent_id = m.agent_id AND s.subagent_id = m.subagent_id " +
          "WHERE messages_fts MATCH ? AND m.time >= ? AND m.time <= ? ORDER BY rank, m.time DESC LIMIT 5000",
      )
      .all(expression, time.since, time.until)
      .map(toHit);
  }

  /** Every message of the given scopes, newest first, a page at a time. */
  page(
    scopes: readonly IndexScope[],
    time: { since: number; until: number },
    offset: number,
    limit: number,
  ): MessageHit[] {
    this.select(scopes);
    return this.db
      .prepare(
        "SELECT m.id, m.agent_id, m.subagent_id, m.seq, m.role, m.time, m.text, 0 AS rank " +
          "FROM messages m JOIN temp.selected s ON s.agent_id = m.agent_id AND s.subagent_id = m.subagent_id " +
          "WHERE m.time >= ? AND m.time <= ? ORDER BY m.time DESC, m.id DESC LIMIT ? OFFSET ?",
      )
      .all(time.since, time.until, limit, offset)
      .map(toHit);
  }

  /** The messages before and after one, in the same scope. */
  neighbors(hit: IndexScope & { seq: number }): { before?: string; after?: string } {
    const read = (comparison: "<" | ">", order: "DESC" | "ASC") =>
      this.db
        .prepare(
          `SELECT substr(text, 1, 400) AS text FROM messages WHERE agent_id = ? AND subagent_id = ? AND seq ${comparison} ? ORDER BY seq ${order} LIMIT 1`,
        )
        .get(hit.agentId, hit.subagentId, hit.seq);
    const before = read("<", "DESC");
    const after = read(">", "ASC");
    return {
      ...(before ? { before: String(before.text) } : {}),
      ...(after ? { after: String(after.text) } : {}),
    };
  }

  close(): void {
    this.db.close();
  }

  private select(scopes: readonly IndexScope[]): void {
    this.db.exec("DELETE FROM temp.selected");
    const insert = this.db.prepare("INSERT OR IGNORE INTO temp.selected VALUES (?, ?)");
    this.transaction(() => {
      for (const scope of scopes) insert.run(scope.agentId, scope.subagentId);
    });
  }

  private purge(agentId: string, subagentId: string): void {
    this.db
      .prepare("DELETE FROM messages WHERE agent_id = ? AND subagent_id = ?")
      .run(agentId, subagentId);
    this.db
      .prepare("DELETE FROM scopes WHERE agent_id = ? AND subagent_id = ?")
      .run(agentId, subagentId);
  }

  private transaction(work: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

async function openDatabase(file: string): Promise<Database> {
  try {
    await (await openFile(file, "wx", 0o600)).close();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
    throw new Error("Unsafe transcript index file");
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
    DatabaseSync: new (file: string) => Database;
  };
  const db = new DatabaseSync(file);
  try {
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version !== 0 && version !== SCHEMA_VERSION) throw new Error("Unknown index version");
    db.exec("PRAGMA busy_timeout=1000; PRAGMA secure_delete=ON;");
    if (version === 0)
      db.exec(`BEGIN IMMEDIATE; ${SCHEMA} PRAGMA user_version=${SCHEMA_VERSION}; COMMIT;`);
    db.exec("INSERT INTO messages_fts(messages_fts, rank) VALUES ('secure-delete', 1)");
    db.exec(
      "CREATE TEMP TABLE selected (agent_id TEXT, subagent_id TEXT, PRIMARY KEY (agent_id, subagent_id))",
    );
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function toHit(row: Record<string, unknown>): MessageHit {
  return {
    id: Number(row.id),
    agentId: String(row.agent_id),
    subagentId: String(row.subagent_id),
    seq: Number(row.seq),
    role: row.role === "user" ? "user" : "assistant",
    time: Number(row.time),
    text: String(row.text),
    rank: Number(row.rank),
  };
}
