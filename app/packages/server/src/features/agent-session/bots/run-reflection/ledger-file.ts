import { randomUUID } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ReflectionLedger, ReflectionLedgerEntry } from "./contracts.js";

const FILE_NAME = "ledger.json";
/** Hard bounds: the file never holds more than this many rows or bytes. */
export const REFLECTION_LEDGER_MAX_ENTRIES = 500;
export const REFLECTION_LEDGER_MAX_BYTES = 128 * 1024;
/** Longer than the largest owner-settable gap (7 days) so the gap rule never loses its anchor. */
export const REFLECTION_LEDGER_RETENTION_MS = 8 * 24 * 60 * 60_000;

const StateSchema = z.strictObject({
  version: z.literal(1),
  entries: z
    .array(
      z.strictObject({
        agentId: z.string().min(1).max(200),
        runId: z.string().min(1).max(200),
        atMs: z.number().int().nonnegative(),
      }),
    )
    .max(REFLECTION_LEDGER_MAX_ENTRIES),
});

export interface FileReflectionLedgerOptions {
  /** Daemon-owned state directory, e.g. `<paseoHome>/song/run-reflection`. */
  directory: string;
  now?: () => number;
  diagnostic?: (code: string) => void;
}

function readState(file: string): ReflectionLedgerEntry[] | "missing" | "corrupt" {
  let stat;
  try {
    stat = lstatSync(file);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "corrupt";
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > REFLECTION_LEDGER_MAX_BYTES)
    return "corrupt";
  try {
    const parsed = StateSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success ? parsed.data.entries : "corrupt";
  } catch {
    return "corrupt";
  }
}

function writeAtomic(directory: string, entries: readonly ReflectionLedgerEntry[]): void {
  const bytes = JSON.stringify({ version: 1, entries });
  if (Buffer.byteLength(bytes) > REFLECTION_LEDGER_MAX_BYTES)
    throw new Error("SONG_RUN_REFLECTION_LEDGER_TOO_LARGE");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    const fd = openSync(temporary, "wx", 0o600);
    try {
      writeSync(fd, bytes, 0, "utf8");
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, path.join(directory, FILE_NAME));
  } finally {
    rmSync(temporary, { force: true });
  }
}

/**
 * Durable dedupe and rate-limit ledger for reflection. Rows survive a daemon restart, so a run is
 * never reflected twice and the per-day caps and per-bot gap hold across restarts.
 *
 * - Construction reads one small file synchronously; nothing else happens at import time.
 * - `record` writes the whole file atomically (temp file, fsync, rename) BEFORE memory changes and
 *   throws on failure. The reflection service records before it delivers, so an unwritable ledger
 *   means no reflection is sent, and a crash after the write means the run is never replayed.
 * - Bounded: at most 500 rows, 128 KiB, and nothing older than 8 days.
 * - A corrupt or oversized file is moved aside (`ledger.corrupt-<time>.json`) and the ledger
 *   starts empty with a diagnostic; it is never silently overwritten in place.
 */
export function createFileReflectionLedger(options: FileReflectionLedgerOptions): ReflectionLedger {
  const now = options.now ?? Date.now;
  const file = path.join(options.directory, FILE_NAME);
  const prune = (entries: readonly ReflectionLedgerEntry[]): ReflectionLedgerEntry[] =>
    entries
      .filter((entry) => now() - entry.atMs < REFLECTION_LEDGER_RETENTION_MS)
      .slice(-REFLECTION_LEDGER_MAX_ENTRIES);

  let entries: ReflectionLedgerEntry[] = [];
  const loaded = readState(file);
  if (loaded === "corrupt") {
    options.diagnostic?.("SONG_RUN_REFLECTION_LEDGER_CORRUPT");
    try {
      renameSync(file, path.join(options.directory, `ledger.corrupt-${now()}.json`));
    } catch {
      // Nothing more can be done; the next successful write replaces the file atomically.
    }
  } else if (loaded !== "missing") {
    entries = prune(loaded);
  }

  return {
    list: () => entries,
    record(entry) {
      const next = prune([...entries, entry]);
      writeAtomic(options.directory, next);
      entries = next;
    },
  };
}
