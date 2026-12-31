// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Agent and workspace records in the daemon database. After Paseo's
// packages/server/src/server/agent/agent-storage-table.ts and workspace-registry-table.ts
// (getpaseo/paseo 355ff46), changed for Amble: the JSON files are still written and stay the
// saved record, so an older Amble and every tool that reads them keep working. The database
// holds a copy of each file's text with the file's signature, and is only believed while the
// signature still matches. Losing or damaging it therefore loses nothing.
import type { BigIntStats } from "node:fs";
import { stat } from "node:fs/promises";
import type { Logger } from "pino";
import type { DaemonDatabase, SchemaModule } from "../../database/index.js";

const SCHEMA_V1 = `
CREATE TABLE records_agents (
  path TEXT PRIMARY KEY,
  signature TEXT NOT NULL,
  content TEXT NOT NULL
);
CREATE TABLE records_workspaces (
  position INTEGER PRIMARY KEY,
  content TEXT NOT NULL
);
CREATE TABLE records_files (
  name TEXT PRIMARY KEY,
  signature TEXT NOT NULL
);
`;

export const recordsSchema: SchemaModule = {
  name: "records",
  migrations: [{ up: (sql) => sql.exec(SCHEMA_V1) }],
};

const WORKSPACES_FILE = "workspaces";

export interface CachedAgentRecord {
  signature: string;
  content: string;
}

/**
 * No method throws. A database that fails only costs speed: the caller reads the files, and a
 * copy that could not be updated no longer matches its file's signature.
 */
export interface RecordDatabase {
  /** Keyed by the record file's path relative to the agents folder, with `/` separators. */
  readAgents(): Map<string, CachedAgentRecord>;
  writeAgents(input: {
    put?: Iterable<readonly [string, CachedAgentRecord]>;
    remove?: Iterable<string>;
  }): void;
  /** The workspace records as saved, or null unless the file still has this signature. */
  readWorkspaces(signature: string): unknown[] | null;
  /** A null signature forgets the copy. */
  writeWorkspaces(signature: string | null, records: readonly unknown[]): void;
}

function signatureOf(stats: BigIntStats): string {
  return `${stats.size}:${stats.mtimeNs}:${stats.ino}`;
}

/** Null when the file cannot be examined; the caller then reads it as before. */
export async function fileSignature(filePath: string): Promise<string | null> {
  try {
    return signatureOf(await stat(filePath, { bigint: true }));
  } catch {
    return null;
  }
}

export function createRecordDatabase(database: DaemonDatabase, logger: Logger): RecordDatabase {
  let reported = false;
  function attempt<T>(fallback: T, run: () => T): T {
    try {
      return run();
    } catch (error) {
      if (!reported) {
        reported = true;
        logger.warn({ err: error }, "Record database unavailable; using the record files");
      }
      return fallback;
    }
  }

  return {
    readAgents: () =>
      attempt(new Map<string, CachedAgentRecord>(), () =>
        database.read(
          (sql) =>
            new Map(
              sql
                .all<{ path: string; signature: string; content: string }>(
                  "SELECT path, signature, content FROM records_agents",
                )
                .map((row) => [row.path, { signature: row.signature, content: row.content }]),
            ),
        ),
      ),
    writeAgents: ({ put, remove }) =>
      attempt(undefined, () =>
        database.write((sql) => {
          for (const path of remove ?? []) {
            sql.run("DELETE FROM records_agents WHERE path = ?", path);
          }
          for (const [path, record] of put ?? []) {
            sql.run(
              "INSERT INTO records_agents (path, signature, content) VALUES (?, ?, ?) " +
                "ON CONFLICT (path) DO UPDATE SET signature = excluded.signature, " +
                "content = excluded.content",
              path,
              record.signature,
              record.content,
            );
          }
        }),
      ),
    readWorkspaces: (signature) =>
      attempt(null, () =>
        database.read((sql) => {
          const file = sql.get<{ signature: string }>(
            "SELECT signature FROM records_files WHERE name = ?",
            WORKSPACES_FILE,
          );
          const rows = sql.all<{ content: string }>(
            "SELECT content FROM records_workspaces ORDER BY position",
          );
          // A short list must never be believed: the next save would write it over the file.
          if (file?.signature !== `${rows.length}:${signature}`) return null;
          return rows.map((row) => JSON.parse(row.content) as unknown);
        }),
      ),
    writeWorkspaces: (signature, records) =>
      attempt(undefined, () =>
        database.write((sql) => {
          sql.run("DELETE FROM records_files WHERE name = ?", WORKSPACES_FILE);
          sql.run("DELETE FROM records_workspaces");
          if (signature === null) return;
          records.forEach((record, position) => {
            sql.run(
              "INSERT INTO records_workspaces (position, content) VALUES (?, ?)",
              position,
              JSON.stringify(record),
            );
          });
          sql.run(
            "INSERT INTO records_files (name, signature) VALUES (?, ?)",
            WORKSPACES_FILE,
            `${records.length}:${signature}`,
          );
        }),
      ),
  };
}
