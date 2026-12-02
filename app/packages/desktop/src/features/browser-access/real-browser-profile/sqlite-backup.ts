import { backup, DatabaseSync } from "node:sqlite";
import { promises as fs } from "node:fs";
import type { SqliteBackup } from "./snapshot.js";

/**
 * SQLite online backup (Electron 44 / Node 24 `node:sqlite`). Reads the source read-only so a
 * running browser's committed state is folded in, and refuses rather than raw-copying when a
 * write lock stops progress before the deadline.
 */
export const nodeSqliteBackup: SqliteBackup = async (source, destination, deadlineMs) => {
  const db = new DatabaseSync(source, { readOnly: true });
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      backup(db, destination, { rate: 256 }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("SQLite backup made no progress; a running browser holds a lock")),
          deadlineMs,
        );
      }),
    ]);
  } catch (error) {
    await fs.rm(destination, { force: true }).catch(() => {});
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    try {
      db.close();
    } catch {
      // Already closed.
    }
  }
};
