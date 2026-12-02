import { closeSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { ManagerError } from "./errors.js";

interface Statement {
  get(...values: unknown[]): Record<string, unknown> | undefined;
  all(...values: unknown[]): Array<Record<string, unknown>>;
  run(...values: unknown[]): unknown;
}

interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}

/** Transactional metadata only. This database never schedules or launches work. */
export class ManagerDatabase {
  private readonly database: Database;
  private closed = false;

  constructor(file: string) {
    let opened: Database | undefined;
    try {
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      try {
        closeSync(openSync(file, "wx", 0o600));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error();
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
        DatabaseSync: new (filename: string) => Database;
      };
      opened = new DatabaseSync(file);
      const version = opened.prepare("PRAGMA user_version").get()?.user_version;
      if (version !== 0 && version !== 1) throw new Error();
      if (
        version === 0 &&
        opened.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().length
      )
        throw new Error();
      opened.exec(
        "PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=5000;",
      );
      if (
        opened.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete" ||
        opened.prepare("PRAGMA synchronous").get()?.synchronous !== 3
      )
        throw new Error();
      this.database = opened;
      if (version === 0)
        this.transaction(() => {
          this.database.exec(`CREATE TABLE manager_records (
            kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id)
          ); CREATE TABLE manager_resolutions (
            identity TEXT PRIMARY KEY, body TEXT NOT NULL
          ); CREATE TABLE manager_requests (
            identity TEXT PRIMARY KEY, digest TEXT NOT NULL, body TEXT NOT NULL
          ); PRAGMA user_version=1;`);
        });
      // Existing files must have the expected tables; never silently repair missing data.
      for (const table of ["manager_records", "manager_resolutions", "manager_requests"])
        this.database.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get();
    } catch {
      try {
        opened?.close();
      } catch {
        // Preserve the original redacted failure.
      }
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  prepare(sql: string): Statement {
    if (this.closed) throw new ManagerError("MANAGER_STORAGE_FAILED");
    try {
      return this.database.prepare(sql);
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  transaction<T>(operation: () => T): T {
    if (this.closed) throw new ManagerError("MANAGER_STORAGE_FAILED");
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
        throw new ManagerError("MANAGER_STORAGE_FAILED");
      }
      if (error instanceof ManagerError) throw error;
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  close(): void {
    if (this.closed) return;
    this.database.close();
    this.closed = true;
  }
}
