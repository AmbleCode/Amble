import type { DaemonDatabase, SchemaModule } from "../../../server/database/index.js";

const SCHEMA_V1 = `
CREATE TABLE chat_artifacts (
  agent_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  source TEXT NOT NULL,
  tier TEXT NOT NULL,
  label TEXT NOT NULL,
  path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER,
  captured_at INTEGER NOT NULL,
  content_hash TEXT,
  deleted_at INTEGER,
  PRIMARY KEY (agent_id, artifact_id)
);
CREATE INDEX chat_artifacts_content ON chat_artifacts (content_hash)
  WHERE content_hash IS NOT NULL;

CREATE TABLE chat_artifact_scans (
  agent_id TEXT NOT NULL,
  subagent_id TEXT NOT NULL,
  epoch TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (agent_id, subagent_id)
);

CREATE TABLE chat_artifact_expiries (
  agent_id TEXT PRIMARY KEY,
  expired_at INTEGER NOT NULL
);
`;

/** The chat artifact record in the daemon database. Additive: older daemons ignore it. */
export const chatArtifactsSchema: SchemaModule = {
  name: "chat_artifacts",
  migrations: [{ up: (sql) => sql.exec(SCHEMA_V1) }],
};

export interface ArtifactRecord {
  artifactId: string;
  source: "agent" | "upload" | "image";
  tier: "deliverable" | "working";
  label: string;
  path: string;
  mimeType: string;
  size: number | null;
  capturedAt: number;
  contentHash: string | null;
  /** Set once removed by a person: the entry stays only so old history cannot list it again. */
  deletedAt: number | null;
}

interface Row {
  artifact_id: string;
  source: ArtifactRecord["source"];
  tier: ArtifactRecord["tier"];
  label: string;
  path: string;
  mime_type: string;
  size: number | null;
  captured_at: number;
  content_hash: string | null;
  deleted_at: number | null;
}

function toRecord(row: Row): ArtifactRecord {
  return {
    artifactId: row.artifact_id,
    source: row.source,
    tier: row.tier,
    label: row.label,
    path: row.path,
    mimeType: row.mime_type,
    size: row.size,
    capturedAt: row.captured_at,
    contentHash: row.content_hash,
    deletedAt: row.deleted_at,
  };
}

export class ChatArtifactStore {
  constructor(private readonly database: DaemonDatabase) {}

  get(agentId: string, artifactId: string): ArtifactRecord | null {
    const row = this.database.read((sql) =>
      sql.get<Row>(
        "SELECT * FROM chat_artifacts WHERE agent_id = ? AND artifact_id = ?",
        agentId,
        artifactId,
      ),
    );
    return row ? toRecord(row) : null;
  }

  /** Everything not deleted, oldest first. */
  list(agentId: string): ArtifactRecord[] {
    return this.database
      .read((sql) =>
        sql.all<Row>(
          "SELECT * FROM chat_artifacts WHERE agent_id = ? AND deleted_at IS NULL " +
            "ORDER BY captured_at, rowid",
          agentId,
        ),
      )
      .map(toRecord);
  }

  /** Entries a person removed from this chat's list, remembered so old history cannot list them again. */
  removed(agentId: string): ArtifactRecord[] {
    return this.database
      .read((sql) =>
        sql.all<Row>(
          "SELECT * FROM chat_artifacts WHERE agent_id = ? AND deleted_at IS NOT NULL " +
            "ORDER BY deleted_at, rowid",
          agentId,
        ),
      )
      .map(toRecord);
  }

  /** Every chat that still has an artifact record, scan position or expiry. */
  agentIds(): string[] {
    return this.database.read((sql) =>
      sql
        .all<{ agent_id: string }>(
          "SELECT agent_id FROM chat_artifacts UNION " +
            "SELECT agent_id FROM chat_artifact_scans UNION " +
            "SELECT agent_id FROM chat_artifact_expiries",
        )
        .map((row) => row.agent_id),
    );
  }

  /** Content hashes any live (not deleted) entry still refers to. */
  usedHashes(): string[] {
    return this.database.read((sql) =>
      sql
        .all<{ content_hash: string }>(
          "SELECT DISTINCT content_hash FROM chat_artifacts WHERE content_hash IS NOT NULL",
        )
        .map((row) => row.content_hash),
    );
  }

  count(agentId: string): number {
    return this.database.read(
      (sql) =>
        sql.get<{ total: number }>(
          "SELECT COUNT(*) AS total FROM chat_artifacts WHERE agent_id = ?",
          agentId,
        )?.total ?? 0,
    );
  }

  copiedBytes(agentId: string): number {
    return this.database.read(
      (sql) =>
        sql.get<{ total: number | null }>(
          "SELECT SUM(size) AS total FROM chat_artifacts " +
            "WHERE agent_id = ? AND content_hash IS NOT NULL",
          agentId,
        )?.total ?? 0,
    );
  }

  save(agentId: string, record: ArtifactRecord): void {
    this.database.write((sql) =>
      sql.run(
        "INSERT INTO chat_artifacts (agent_id, artifact_id, source, tier, label, path, mime_type, " +
          "size, captured_at, content_hash, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT (agent_id, artifact_id) DO UPDATE SET tier = excluded.tier, " +
          "label = excluded.label, size = excluded.size, captured_at = excluded.captured_at, " +
          "content_hash = excluded.content_hash, deleted_at = excluded.deleted_at",
        agentId,
        record.artifactId,
        record.source,
        record.tier,
        record.label,
        record.path,
        record.mimeType,
        record.size,
        record.capturedAt,
        record.contentHash,
        record.deletedAt,
      ),
    );
  }

  /** Marks entries deleted and returns the copies they released. */
  markDeleted(agentId: string, artifactId: string | undefined, now: number): string[] {
    return this.database.write((sql) => {
      const filter = artifactId === undefined ? "" : " AND artifact_id = ?";
      const params = artifactId === undefined ? [agentId] : [agentId, artifactId];
      const released = sql.all<{ content_hash: string }>(
        "SELECT content_hash FROM chat_artifacts " +
          `WHERE agent_id = ? AND content_hash IS NOT NULL${filter}`,
        ...params,
      );
      sql.run(
        "UPDATE chat_artifacts SET deleted_at = ?, content_hash = NULL " +
          `WHERE agent_id = ?${filter}`,
        now,
        ...params,
      );
      return released.map((row) => row.content_hash);
    });
  }

  /** Removes every trace of a chat's list and returns the copies it released. */
  purge(agentId: string): string[] {
    return this.database.write((sql) => {
      const released = sql.all<{ content_hash: string }>(
        "SELECT content_hash FROM chat_artifacts WHERE agent_id = ? AND content_hash IS NOT NULL",
        agentId,
      );
      sql.run("DELETE FROM chat_artifacts WHERE agent_id = ?", agentId);
      sql.run("DELETE FROM chat_artifact_scans WHERE agent_id = ?", agentId);
      sql.run("DELETE FROM chat_artifact_expiries WHERE agent_id = ?", agentId);
      return released.map((row) => row.content_hash);
    });
  }

  isCopyUsed(contentHash: string): boolean {
    return this.database.read(
      (sql) =>
        sql.get("SELECT 1 FROM chat_artifacts WHERE content_hash = ? LIMIT 1", contentHash) !==
        undefined,
    );
  }

  cursor(agentId: string, subagentId: string): { epoch: string; seq: number } | null {
    return (
      this.database.read((sql) =>
        sql.get<{ epoch: string; seq: number }>(
          "SELECT epoch, seq FROM chat_artifact_scans WHERE agent_id = ? AND subagent_id = ?",
          agentId,
          subagentId,
        ),
      ) ?? null
    );
  }

  setCursor(agentId: string, subagentId: string, cursor: { epoch: string; seq: number }): void {
    this.database.write((sql) =>
      sql.run(
        "INSERT INTO chat_artifact_scans (agent_id, subagent_id, epoch, seq) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT (agent_id, subagent_id) DO UPDATE SET epoch = excluded.epoch, " +
          "seq = excluded.seq",
        agentId,
        subagentId,
        cursor.epoch,
        cursor.seq,
      ),
    );
  }

  /** When retention last removed this chat's artifacts. Older history is not read back. */
  expiredAt(agentId: string): number | null {
    return this.database.read(
      (sql) =>
        sql.get<{ expired_at: number }>(
          "SELECT expired_at FROM chat_artifact_expiries WHERE agent_id = ?",
          agentId,
        )?.expired_at ?? null,
    );
  }

  /** Drops the chat's entries and records when, returning the copies released. */
  expire(agentId: string, now: number): string[] {
    return this.database.write((sql) => {
      const released = this.purge(agentId);
      sql.run(
        "INSERT INTO chat_artifact_expiries (agent_id, expired_at) VALUES (?, ?)",
        agentId,
        now,
      );
      return released;
    });
  }
}
