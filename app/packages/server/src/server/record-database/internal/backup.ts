// One copy of the saved records and the database, taken before the database first holds records.
// Nothing here changes a file that already exists. Interrupted runs leave only a `.partial`
// folder, which the next run replaces; the final name appears only when the copy is complete.
import { access, copyFile, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Logger } from "pino";

export const RECORD_BACKUP_DIRECTORY = path.join("backups", "before-record-database");

const PROJECT_FILES = ["projects.json", "workspaces.v2.json", "workspaces.json"];

const NOTE = `This is a copy of your chat list, workspaces and database, made once before Amble
started keeping them in its database. Amble still saves chats and workspaces in their usual
files, so an older Amble reads them without using this folder.

It contains chats as they were then, including any deleted since. You can delete this folder
once you are happy with the update.
`;

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function entriesOf(directory: string) {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

async function copyIfPresent(from: string, to: string): Promise<void> {
  try {
    await copyFile(from, to);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

/** The same files the chat list is read from: `*.json` in `agents/` or one folder below it. */
async function copyAgentRecords(from: string, to: string): Promise<void> {
  for (const entry of await entriesOf(from)) {
    const source = path.join(from, entry.name);
    if (entry.isFile() && entry.name.endsWith(".json")) {
      await mkdir(to, { recursive: true });
      await copyIfPresent(source, path.join(to, entry.name));
    } else if (entry.isDirectory()) {
      for (const file of await entriesOf(source)) {
        if (!file.isFile() || !file.name.endsWith(".json")) continue;
        await mkdir(path.join(to, entry.name), { recursive: true });
        await copyIfPresent(path.join(source, file.name), path.join(to, entry.name, file.name));
      }
    }
  }
}

/** A consistent copy, including what is still in the write-ahead log. */
function copyDatabase(from: string, to: string, logger: Logger): boolean {
  const sqlite = process.getBuiltinModule?.("node:sqlite");
  if (!sqlite) return false;
  let connection: import("node:sqlite").DatabaseSync | undefined;
  try {
    connection = new sqlite.DatabaseSync(from, { readOnly: true, timeout: 5000 });
    connection.prepare("VACUUM INTO ?").run(to);
    return true;
  } catch (error) {
    logger.warn({ err: error }, "Could not copy the database consistently; copying its files");
    return false;
  } finally {
    connection?.close();
  }
}

/**
 * True when the backup exists, now or from an earlier start. False when it could not be made, in
 * which case the caller leaves the database without records and the next start tries again.
 */
export async function backupBeforeRecordDatabase(input: {
  home: string;
  agentsPath: string;
  databasePath: string;
  logger: Logger;
}): Promise<boolean> {
  const target = path.join(input.home, RECORD_BACKUP_DIRECTORY);
  const partial = `${target}.partial`;
  try {
    if (await exists(target)) return true;
    await rm(partial, { recursive: true, force: true });
    await mkdir(partial, { recursive: true, mode: 0o700 });
    await copyAgentRecords(input.agentsPath, path.join(partial, "agents"));
    await mkdir(path.join(partial, "projects"), { recursive: true });
    for (const name of PROJECT_FILES) {
      await copyIfPresent(
        path.join(input.home, "projects", name),
        path.join(partial, "projects", name),
      );
    }
    const databaseName = path.basename(input.databasePath);
    const databaseCopy = path.join(partial, databaseName);
    if (
      (await exists(input.databasePath)) &&
      !copyDatabase(input.databasePath, databaseCopy, input.logger)
    ) {
      await rm(databaseCopy, { force: true });
      for (const suffix of ["", "-wal"]) {
        await copyIfPresent(`${input.databasePath}${suffix}`, `${databaseCopy}${suffix}`);
      }
    }
    await writeFile(path.join(partial, "README.txt"), NOTE, { mode: 0o600 });
    await rename(partial, target);
    input.logger.info({ backup: target }, "Backed up records before using the database for them");
    return true;
  } catch (error) {
    input.logger.error(
      { err: error, backup: target },
      "Could not back up the records; continuing with the record files only",
    );
    await rm(partial, { recursive: true, force: true }).catch(() => undefined);
    return false;
  }
}
