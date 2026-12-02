import { closeSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import {
  AgentMemoryError,
  assertMemoryAccess,
  MemoryScanSchema,
  type MemoryAccess,
  type MemoryConsent,
  type MemoryScanner,
} from "../../knowledge-and-memory/project-lessons/index.js";
import type { PastConversationSearchResult } from "./search-contracts.js";
import { boundedSearch } from "./deadline.js";

interface Statement {
  get(...values: unknown[]): Record<string, unknown> | undefined;
  all(...values: unknown[]): Record<string, unknown>[];
  run(...values: unknown[]): unknown;
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}
const TranscriptSchema = z.strictObject({
  projectId: z.string().min(1).max(120),
  conversationId: z.string().min(1).max(120),
  revision: z.string().min(1).max(200),
  complete: z.boolean(),
  rows: z
    .array(
      z.strictObject({
        seq: z.number().int().safe().nonnegative(),
        timestamp: z.string().datetime(),
        role: z.enum(["user", "assistant", "reasoning", "tool"]),
        text: z.string().max(262144),
      }),
    )
    .max(20000),
});
export type IndexedConversationSource = z.infer<typeof TranscriptSchema>;
export interface ConversationMemoryIndexPorts {
  /** Explicit indexing/search consent, separate from Memory Off; never agent-configurable. */
  readConsent(access: MemoryAccess): Promise<MemoryConsent>;
  /** Canonical history owner: no provider startup, new file crawling or tool/reasoning exposure. */
  readConversation(
    access: MemoryAccess,
    conversationId: string,
  ): Promise<IndexedConversationSource>;
  /** Live principal, visibility, project identity AND exact canonical revision. */
  isCurrent(access: MemoryAccess, conversationId: string, revision: string): Promise<boolean>;
  authorizeConversation(access: MemoryAccess, conversationId: string): Promise<boolean>;
  /** Existing authorized directory, including archived visible conversations. */
  listConversations(access: MemoryAccess): Promise<{ ids: string[]; complete: boolean }>;
  scanContent: MemoryScanner;
  now?(): number;
}

/** Disposable FTS5 projection of canonical visible text. Construction is host-only;
 * indexing is explicit, and the canonical history owner remains authoritative. */
export class ConversationMemoryIndex {
  private readonly db: Database;
  private closed = false;
  constructor(
    file: string,
    private readonly ports: ConversationMemoryIndexPorts,
  ) {
    let db: Database | undefined;
    try {
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      try {
        closeSync(openSync(file, "wx", 0o600));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error();
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
        DatabaseSync: new (file: string) => Database;
      };
      db = new DatabaseSync(file);
      const version = db.prepare("PRAGMA user_version").get()?.user_version;
      if (version !== 0 && version !== 1) throw new Error();
      if (
        version === 0 &&
        db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().length
      )
        throw new Error();
      db.exec(
        "PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=1000; PRAGMA max_page_count=65536;",
      );
      if (version === 0)
        db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE memory_conversations(project_id TEXT NOT NULL, conversation_id TEXT NOT NULL, revision TEXT NOT NULL, consent_revision TEXT NOT NULL, complete INTEGER NOT NULL, indexed_at TEXT NOT NULL, PRIMARY KEY(project_id,conversation_id));
        CREATE VIRTUAL TABLE memory_text USING fts5(project_id UNINDEXED,conversation_id UNINDEXED,revision UNINDEXED,seq UNINDEXED,timestamp UNINDEXED,role UNINDEXED,text,tokenize='unicode61');
        PRAGMA user_version=1; COMMIT;`);
      db.prepare(
        "SELECT project_id,conversation_id,revision FROM memory_conversations LIMIT 1",
      ).get();
      db.prepare("SELECT text FROM memory_text LIMIT 1").get();
      db.exec(
        "PRAGMA secure_delete=ON; INSERT INTO memory_text(memory_text,rank) VALUES('secure-delete',1);",
      );
      this.db = db;
    } catch {
      try {
        db?.close();
      } catch {}
      throw new AgentMemoryError("UNAVAILABLE");
    }
  }
  private async check(access: MemoryAccess, consentRevision?: string) {
    if (this.closed) throw new AgentMemoryError("UNAVAILABLE");
    await assertMemoryAccess(access);
    if (access.scope.kind !== "project") throw new AgentMemoryError("DENIED");
    const consent = await this.ports.readConsent(access);
    await assertMemoryAccess(access);
    if (!consent.enabled || (consentRevision !== undefined && consent.revision !== consentRevision))
      throw new AgentMemoryError("CONSENT_REQUIRED");
    if (this.closed) throw new AgentMemoryError("UNAVAILABLE");
    return { projectId: access.scope.projectId, consent };
  }
  private purge(projectId: string, conversationId: string): void {
    this.db
      .prepare("DELETE FROM memory_text WHERE project_id=? AND conversation_id=?")
      .run(projectId, conversationId);
    this.db
      .prepare("DELETE FROM memory_conversations WHERE project_id=? AND conversation_id=?")
      .run(projectId, conversationId);
  }
  private prune(): void {
    const cutoff = new Date((this.ports.now?.() ?? Date.now()) - 90 * 86400000).toISOString();
    for (const row of this.db
      .prepare("SELECT project_id,conversation_id FROM memory_conversations WHERE indexed_at < ?")
      .all(cutoff))
      this.purge(String(row.project_id), String(row.conversation_id));
    // The projection is regenerable. Keep at most 1024 conversations, 80000 text
    // rows and 32 MiB text globally; evict oldest complete units, never snippets.
    for (let i = 0; i < 1025; i++) {
      const counts = this.db
        .prepare(
          "SELECT count(*) AS rows,COALESCE(sum(length(CAST(text AS BLOB))),0) AS bytes FROM memory_text",
        )
        .get()!;
      const count = this.db.prepare("SELECT count(*) AS count FROM memory_conversations").get()!;
      if (
        Number(count.count) <= 1024 &&
        Number(counts.rows) <= 80000 &&
        Number(counts.bytes) <= 32 * 1024 * 1024
      )
        break;
      const oldest = this.db
        .prepare(
          "SELECT project_id,conversation_id FROM memory_conversations ORDER BY indexed_at,project_id,conversation_id LIMIT 1",
        )
        .get();
      if (!oldest) break;
      this.purge(String(oldest.project_id), String(oldest.conversation_id));
    }
  }
  async indexConversation(access: MemoryAccess, conversationId: string): Promise<void> {
    if (access.actor !== "owner") throw new AgentMemoryError("DENIED");
    const { projectId, consent } = await this.check(access);
    if (!conversationId || conversationId.length > 120) throw new AgentMemoryError("INVALID");
    if (!(await this.ports.authorizeConversation(access, conversationId)))
      throw new AgentMemoryError("DENIED");
    await this.check(access, consent.revision);
    const source = TranscriptSchema.parse(
      await this.ports.readConversation(access, conversationId),
    );
    await this.check(access, consent.revision);
    if (source.projectId !== projectId || source.conversationId !== conversationId)
      throw new AgentMemoryError("DENIED");
    if (
      Buffer.byteLength(JSON.stringify(source)) > 16 * 1024 * 1024 ||
      new Set(source.rows.map((row) => row.seq)).size !== source.rows.length
    )
      throw new AgentMemoryError("LIMIT");
    if (
      !(await this.ports.isCurrent(access, conversationId, source.revision)) ||
      !(await this.ports.authorizeConversation(access, conversationId))
    )
      throw new AgentMemoryError("EVIDENCE_CHANGED");
    await this.check(access, consent.revision);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("DELETE FROM memory_text WHERE project_id=? AND conversation_id=?")
        .run(projectId, conversationId);
      const insert = this.db.prepare(
        "INSERT INTO memory_text(project_id,conversation_id,revision,seq,timestamp,role,text) VALUES(?,?,?,?,?,?,?)",
      );
      for (const row of source.rows)
        if (row.role === "user" || row.role === "assistant")
          insert.run(
            projectId,
            conversationId,
            source.revision,
            row.seq,
            row.timestamp,
            row.role,
            row.text,
          );
      this.db
        .prepare("INSERT OR REPLACE INTO memory_conversations VALUES(?,?,?,?,?,?)")
        .run(
          projectId,
          conversationId,
          source.revision,
          consent.revision,
          source.complete ? 1 : 0,
          new Date(this.ports.now?.() ?? Date.now()).toISOString(),
        );
      this.prune();
      this.db.exec("COMMIT");
    } catch {
      this.db.exec("ROLLBACK");
      throw new AgentMemoryError("UNAVAILABLE");
    }
    await this.check(access, consent.revision);
  }
  search(
    access: MemoryAccess,
    query: string,
    signal?: AbortSignal,
  ): Promise<PastConversationSearchResult> {
    return boundedSearch((activeSignal) => this.searchCurrent(access, query, activeSignal), signal);
  }
  private async searchCurrent(
    access: MemoryAccess,
    query: string,
    signal: AbortSignal,
  ): Promise<PastConversationSearchResult> {
    const current = async (revision: string) => {
      if (signal.aborted) throw new AgentMemoryError("CANCELLED");
      await this.check(access, revision);
      if (signal.aborted) throw new AgentMemoryError("CANCELLED");
    };
    const { projectId, consent } = await this.check(access);
    await current(consent.revision);
    this.prune();
    if (query.length > 256) throw new AgentMemoryError("INVALID");
    const tokens = query.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
    if (!tokens.length || tokens.length > 16) throw new AgentMemoryError("INVALID");
    const expression = tokens.map((token) => `"${token}"`).join(" AND ");
    const directory = await this.ports.listConversations(access);
    await current(consent.revision);
    let complete = directory.complete;
    let stale = false;
    let readable = false;
    let truncated = directory.ids.length > 64;
    const matches: PastConversationSearchResult["matches"] = [];
    const revisions = new Map<string, string>();
    for (const id of [...new Set(directory.ids)].slice(0, 64)) {
      if (!(await this.ports.authorizeConversation(access, id))) {
        this.purge(projectId, id);
        complete = false;
        continue;
      }
      await current(consent.revision);
      const metadata = this.db
        .prepare("SELECT * FROM memory_conversations WHERE project_id=? AND conversation_id=?")
        .get(projectId, id);
      if (!metadata) {
        complete = false;
        continue;
      }
      const revision = String(metadata.revision);
      if (
        metadata.consent_revision !== consent.revision ||
        !(await this.ports.isCurrent(access, id, revision))
      ) {
        this.purge(projectId, id);
        complete = false;
        stale = true;
        continue;
      }
      await current(consent.revision);
      readable = true;
      if (metadata.complete !== 1) complete = false;
      revisions.set(id, revision);
      const rows = this.db
        .prepare(
          "SELECT seq,timestamp,role,snippet(memory_text,6,'','','…',24) AS excerpt FROM memory_text WHERE memory_text MATCH ? AND project_id=? AND conversation_id=? AND revision=? LIMIT 21",
        )
        .all(expression, projectId, id, revision);
      if (rows.length > 20) truncated = true;
      for (const row of rows.slice(0, 20)) {
        if (matches.length >= 40) {
          truncated = true;
          break;
        }
        const snippet = String(row.excerpt).slice(0, 180);
        const scan = MemoryScanSchema.parse(
          await this.ports.scanContent(snippet, { source: "conversation-recall" }),
        );
        await current(consent.revision);
        matches.push({
          conversationId: id,
          timestamp: String(row.timestamp),
          seq: Number(row.seq),
          source: row.role === "user" ? "user" : "assistant",
          snippet,
          cachedAt: String(metadata.indexed_at),
          scan,
        });
      }
    }
    // All snippets share a final live revision/visibility fence after scanner awaits.
    for (const [id, revision] of revisions) {
      if (
        !(await this.ports.authorizeConversation(access, id)) ||
        !(await this.ports.isCurrent(access, id, revision))
      ) {
        this.purge(projectId, id);
        revisions.delete(id);
        complete = false;
        stale = true;
      }
      await current(consent.revision);
    }
    return {
      matches: matches.filter((row) => revisions.has(row.conversationId)),
      coverage: {
        status: coverageStatus(complete, truncated, readable),
        truncated,
        stale,
      },
    };
  }
  /** Current owner removes a projection; canonical conversation deletion keeps its existing owner. */
  async forgetConversation(access: MemoryAccess, conversationId: string): Promise<void> {
    if (access.actor !== "owner") throw new AgentMemoryError("DENIED");
    if (this.closed || access.scope.kind !== "project" || !(await access.authorize()))
      throw new AgentMemoryError("DENIED");
    // Cleanup still works with Memory Off or consent revoked. Host event owners
    // must call this before acknowledging canonical deletion/revocation.
    const projectId = access.scope.projectId;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.purge(projectId, conversationId);
      this.db.exec("COMMIT");
    } catch {
      this.db.exec("ROLLBACK");
      throw new AgentMemoryError("UNAVAILABLE");
    }
  }
  /** Canonical owner supplies deletion/archive/visibility events even when the
   * affected agent can no longer query. No projection grants access on its own. */
  async reconcile(access: MemoryAccess): Promise<void> {
    if (
      access.actor !== "owner" ||
      this.closed ||
      access.scope.kind !== "project" ||
      !(await access.authorize())
    )
      throw new AgentMemoryError("DENIED");
    const projectId = access.scope.projectId;
    const directory = await this.ports.listConversations(access);
    if (!(await access.authorize()) || this.closed) throw new AgentMemoryError("DENIED");
    const visible = new Set(directory.ids);
    for (const row of this.db
      .prepare("SELECT conversation_id,revision FROM memory_conversations WHERE project_id=?")
      .all(projectId)) {
      const id = String(row.conversation_id);
      const removed = directory.complete && !visible.has(id);
      const revoked = !(await this.ports.authorizeConversation(access, id));
      const changed =
        !removed && !revoked && !(await this.ports.isCurrent(access, id, String(row.revision)));
      if (!(await access.authorize()) || this.closed) throw new AgentMemoryError("DENIED");
      if (removed || revoked || changed) this.purge(projectId, id);
    }
    this.prune();
  }
  dispose(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
function coverageStatus(
  complete: boolean,
  truncated: boolean,
  readable: boolean,
): PastConversationSearchResult["coverage"]["status"] {
  if (complete && !truncated) return "complete";
  if (readable) return "partial";
  return "unavailable";
}
