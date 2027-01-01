// Rewrites the full paths Amble saved, in the copy of the home that is about to replace the old one.
//
// COMPAT(previousHome): the previous home is never touched. Anything that cannot be rewritten for
// certain blocks the move, so the person keeps working from the previous home.
import { lstat, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import { DEFAULT_HOME_DIRECTORY, PREVIOUS_HOME_DIRECTORY } from "./amble-home.js";

/** A person's or a Bot's own files. They are copied byte for byte and never edited. */
const CONTENT = new Set([
  "Bots",
  "uploads",
  "paseo-attachments",
  "desktop-attachments",
  "plans",
  "workspaces",
  "chat-workspaces",
]);
const DATABASE = /\.(db|sqlite3?)$/;
const RECORD = /\.(jsonl?|toml|ya?ml)$/;
const HISTORY = /\.(jsonl|db|sqlite3?)$/;
const INTEGRITY_KEY = /digest|hmac|signature|checksum|sha-?256|hash/i;
// These providers resume a conversation by its id, whichever folder it now runs in.
const RESUMES_BY_ID = new Set(["claude", "codex"]);
const NAME = PREVIOUS_HOME_DIRECTORY.replaceAll(".", "\\.");
// A path separator, however many times the text holding it was escaped or encoded.
const SEPARATOR = "(?:\\\\+|/)";

export class HomeMoveBlocked extends Error {
  constructor(
    readonly reason: "integrity-record" | "unknown-reference" | "environment" | "provider-history",
    readonly file: string,
  ) {
    super(`${reason}: ${file}`);
  }
}

export interface PathRewrite {
  /** Text with references to the previous home pointing at the new one. */
  apply(text: string): string;
  /** Whether a reference this cannot rewrite is still there. */
  leftOver(text: string): boolean;
}

export function createPathRewrite(
  userHome: string,
  kept: (name: string) => boolean,
  keptNames: readonly string[],
): PathRewrite {
  const segments = userHome
    .split(/[\\/]+/)
    .filter(Boolean)
    .map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const homes = [segments.join(SEPARATOR), "~", "\\$HOME", "\\$\\{HOME\\}", "%USERPROFILE%"];
  const flags = process.platform === "linux" ? "g" : "gi";
  const staying = keptNames.filter(kept).join("|");
  const notKept = staying ? `(?!${SEPARATOR}(?:${staying})(?![\\w-]))` : "";
  const reference = new RegExp(
    `((?:${homes.join("|")})${SEPARATOR})${NAME}(?![\\w.-])${notKept}`,
    flags,
  );
  const remaining = new RegExp(
    `${NAME}(?=\\\\|/|%5C|%2F)${notKept.replace(SEPARATOR, "(?:\\\\+|/|%5C|%2F)")}`,
    process.platform === "linux" ? "" : "i",
  );
  return {
    apply: (text) => text.replace(reference, `$1${DEFAULT_HOME_DIRECTORY}`),
    leftOver: (text) => remaining.test(text),
  };
}

/** Rewrites every record under `staging`, or throws HomeMoveBlocked. */
export async function rewriteRecords(staging: string, rewrite: PathRewrite): Promise<number> {
  let rewritten = 0;
  const visit = async (relative: string, top: string): Promise<void> => {
    for (const entry of await readdir(path.join(staging, relative), { withFileTypes: true })) {
      const child = path.join(relative, entry.name);
      const file = path.join(staging, child);
      const section = top || entry.name;
      // A linked worktree or a virtual environment saves full paths in places Amble does not own.
      if ((entry.name === ".git" && entry.isFile()) || entry.name === "pyvenv.cfg") {
        throw new HomeMoveBlocked("environment", child);
      }
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") await visit(child, section);
        continue;
      }
      if (!entry.isFile() || CONTENT.has(section)) continue;
      // A provider's own history in an account folder is its data. It resumes by id.
      if (section.endsWith("-accounts") && HISTORY.test(entry.name)) continue;
      if (DATABASE.test(entry.name)) rewritten += await rewriteDatabase(file, child, rewrite);
      else if (RECORD.test(entry.name)) rewritten += await rewriteText(file, child, rewrite);
    }
  };
  await visit("", "");
  return rewritten;
}

async function rewriteText(file: string, name: string, rewrite: PathRewrite): Promise<number> {
  const text = await readFile(file, "utf8");
  const next = rewrite.apply(text);
  if (rewrite.leftOver(next)) throw new HomeMoveBlocked("unknown-reference", name);
  if (next === text) return 0;
  if (/\.jsonl?$/.test(name)) {
    const documents = name.endsWith(".jsonl") ? text.split(/\r?\n/).filter(Boolean) : [text];
    for (const document of documents) {
      if (guardedByIntegrity(parse(document, name), rewrite, false)) {
        throw new HomeMoveBlocked("integrity-record", name);
      }
    }
  }
  await writeFile(file, next);
  return 1;
}

function parse(document: string, name: string): unknown {
  try {
    return JSON.parse(document);
  } catch {
    throw new HomeMoveBlocked("unknown-reference", name);
  }
}

/** Whether a path to be rewritten sits in, or under, an object that carries a digest. */
function guardedByIntegrity(value: unknown, rewrite: PathRewrite, guarded: boolean): boolean {
  if (typeof value === "string") return guarded && rewrite.apply(value) !== value;
  if (!value || typeof value !== "object") return false;
  const here = guarded || Object.keys(value).some((key) => INTEGRITY_KEY.test(key));
  return Object.entries(value).some(
    ([key, child]) =>
      guardedByIntegrity(key, rewrite, here) || guardedByIntegrity(child, rewrite, here),
  );
}

function openDatabase(file: string): DatabaseSync {
  // Loaded on use: the test bundler cannot resolve node:sqlite as a static import.
  const sqlite = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
  return new sqlite.DatabaseSync(file);
}

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

async function rewriteDatabase(file: string, name: string, rewrite: PathRewrite): Promise<number> {
  const parts = async () => {
    const read = (part: string) => readFile(part).catch(() => Buffer.alloc(0));
    return [await read(file), await read(`${file}-wal`)];
  };
  if (!(await parts()).some((bytes) => bytes.includes(PREVIOUS_HOME_DIRECTORY))) return 0;
  let changed = 0;
  let database: DatabaseSync | null = null;
  try {
    database = openDatabase(file);
    const tables = database
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'")
      .all() as { name: string; sql: string }[];
    for (const table of tables) {
      if (table.name.startsWith("sqlite_") || /^CREATE VIRTUAL/i.test(table.sql)) continue;
      changed += rewriteTable(database, table.name, name, rewrite);
    }
    // Drops the old text from free pages, so that the check below reads only live data.
    database.exec("VACUUM");
    database.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } catch (error) {
    if (error instanceof HomeMoveBlocked) throw error;
    throw new HomeMoveBlocked("unknown-reference", name);
  } finally {
    database?.close();
  }
  if ((await parts()).some((bytes) => rewrite.leftOver(bytes.toString("latin1")))) {
    throw new HomeMoveBlocked("unknown-reference", name);
  }
  return changed ? 1 : 0;
}

/** Returns how many distinct saved values were rewritten. */
function rewriteTable(
  database: DatabaseSync,
  table: string,
  name: string,
  rewrite: PathRewrite,
): number {
  const columns = (
    database.prepare(`PRAGMA table_info(${quote(table)})`).all() as { name: string }[]
  ).map((column) => column.name);
  const guarded = columns.some((column) => INTEGRITY_KEY.test(column));
  let changed = 0;
  for (const column of columns.map(quote)) {
    const values = database
      .prepare(
        `SELECT DISTINCT ${column} AS value FROM ${quote(table)}
         WHERE typeof(${column}) = 'text' AND ${column} LIKE ?`,
      )
      .all(`%${PREVIOUS_HOME_DIRECTORY}%`) as { value: string }[];
    const update = database.prepare(`UPDATE ${quote(table)} SET ${column} = ? WHERE ${column} = ?`);
    for (const { value } of values) {
      const next = rewrite.apply(value);
      if (rewrite.leftOver(next)) throw new HomeMoveBlocked("unknown-reference", name);
      if (next === value) continue;
      if (guarded) throw new HomeMoveBlocked("integrity-record", name);
      update.run(next, value);
      changed += 1;
    }
  }
  return changed;
}

/**
 * Chats started inside a folder that moves. Providers that file history by folder and cannot
 * resume by id would lose those conversations, so their presence blocks the move.
 */
export async function assertHistorySurvives(staging: string, rewrite: PathRewrite): Promise<void> {
  const agents = path.join(staging, "agents");
  if (!(await lstat(agents).catch(() => null))?.isDirectory()) return;
  for (const entry of await readdir(agents, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const name = path.relative(staging, path.join(entry.parentPath, entry.name));
    const record = parse(await readFile(path.join(staging, name), "utf8"), name) as {
      cwd?: unknown;
      provider?: unknown;
    };
    const moves = typeof record?.cwd === "string" && rewrite.apply(record.cwd) !== record.cwd;
    if (moves && !RESUMES_BY_ID.has(String(record.provider))) {
      throw new HomeMoveBlocked("provider-history", name);
    }
  }
}
