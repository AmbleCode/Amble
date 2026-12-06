import { copyFile, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Logger } from "pino";
import {
  DatabaseOpenError,
  openDaemonDatabase,
  type DaemonDatabase,
  type SchemaModule,
} from "../../../server/database/index.js";
import { salvageTables, type SalvageReport } from "./salvage.js";

/** SQLITE_CORRUPT and SQLITE_NOTADB: the file itself cannot be read as a database. */
const UNREADABLE_FILE_CODES = new Set([11, 26]);
const SIDECAR_SUFFIXES = ["", "-wal", "-shm"] as const;
export const DAEMON_DATABASE_RECOVERED = "DAEMON_DATABASE_RECOVERED";

export interface QuarantinedDatabase {
  /** The untouched copy of the unreadable file. Its `-wal` and `-shm` sit beside it when they existed. */
  quarantinedTo: string;
  /** A plain-text note beside the database that says what happened and what was kept. */
  noticePath: string;
  /** What was read back from the copy into the new database, table by table. */
  salvage: SalvageReport;
}

function isUnreadableFile(error: DatabaseOpenError): boolean {
  const cause = error.cause as { errcode?: unknown; message?: unknown } | undefined;
  if (typeof cause?.errcode === "number") return UNREADABLE_FILE_CODES.has(cause.errcode);
  return /not a database|malformed|corrupt/i.test(String(cause?.message ?? ""));
}

/**
 * Copies the file and its sidecars aside, checks each copy is the same size, and only then removes
 * the originals so a new database can take the path. Nothing is removed unless its copy is complete.
 */
async function copyAside(path: string, stamp: string): Promise<string> {
  const target = `${path}.corrupt-${stamp}`;
  const copied: string[] = [];
  for (const suffix of SIDECAR_SUFFIXES) {
    const from = `${path}${suffix}`;
    const original = await stat(from).catch(() => null);
    if (!original) continue;
    await copyFile(from, `${target}${suffix}`);
    if ((await stat(`${target}${suffix}`)).size !== original.size)
      throw new Error(`The copy of ${from} is incomplete`);
    copied.push(from);
  }
  for (const from of copied) await unlink(from);
  return target;
}

function noticeText(input: {
  path: string;
  quarantinedTo: string;
  salvage: SalvageReport;
}): string {
  const lines = Object.entries(input.salvage.tables).map(
    ([table, count]) => `  ${table}: ${count.restored} restored, ${count.unreadable} unreadable`,
  );
  return [
    "Amble could not read its host database, so it started on a new one.",
    "",
    `Database: ${input.path}`,
    `Untouched copy of the unreadable file: ${input.quarantinedTo}`,
    "",
    input.salvage.opened
      ? "Rows that could still be read were copied into the new database:"
      : "Nothing in the file could be read, so nothing was copied into the new database.",
    ...lines,
    "",
    "The database holds queued agent messages and the saved chat history (timelines).",
    "Anything not restored above is missing from Amble. Chat history can still be rebuilt from",
    "the agent software's own saved sessions when it keeps them. Keep the copy until you are",
    "sure you do not need it; it is never deleted by Amble.",
    "",
  ].join("\n");
}

/**
 * Opens the daemon database. A file that cannot be read as a database at all is copied aside
 * (never deleted), the rows that can still be read are copied into a new database, and the host
 * starts on that, with a loud log entry and a notice file next to the database. Everything else
 * still fails the open: a newer version's schema, a locked file, a missing `node:sqlite`, a failed
 * migration.
 */
export async function openDaemonDatabaseOrQuarantine(input: {
  path: string;
  modules: readonly SchemaModule[];
  logger: Logger;
  open?: typeof openDaemonDatabase;
  now?: () => Date;
}): Promise<{ database: DaemonDatabase; quarantined?: QuarantinedDatabase }> {
  const open = input.open ?? openDaemonDatabase;
  try {
    return { database: open(input) };
  } catch (error) {
    if (!(error instanceof DatabaseOpenError) || !isUnreadableFile(error)) throw error;
    const stamp = (input.now?.() ?? new Date()).toISOString().replace(/[:.]/g, "-");
    const quarantinedTo = await copyAside(input.path, stamp);
    const database = open(input);
    const salvage = salvageTables({ source: quarantinedTo, target: database });
    const noticePath = join(dirname(input.path), `DATABASE-RECOVERED-${stamp}.txt`);
    await writeFile(noticePath, noticeText({ path: input.path, quarantinedTo, salvage }), {
      mode: 0o600,
    });
    input.logger.error(
      { code: DAEMON_DATABASE_RECOVERED, err: error, quarantinedTo, noticePath, salvage },
      "The host database could not be read. A copy was kept and a new database was created; " +
        "see the notice file for what was restored",
    );
    return { database, quarantined: { quarantinedTo, noticePath, salvage } };
  }
}
