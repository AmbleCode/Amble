import { createRequire } from "node:module";
import type { SessionInfo, SessionMessageInfo } from "@opencode/client";

/**
 * SQL used against the shared OpenCode database. They are exported so the query-plan test uses
 * the same statements the migration runs.
 */
export const SHARED_SESSION_SQL = {
  session: [
    "SELECT id, project_id, workspace_id, parent_id, fork_session_id, fork_boundary,",
    "slug, directory, path, title, version, metadata, cost, tokens_input, tokens_output,",
    "tokens_reasoning, tokens_cache_read, tokens_cache_write, revert, permission, agent,",
    "model, time_created, time_updated, time_busy, time_idle, time_viewed, idle_outcome,",
    "time_compacting, time_archived",
    "FROM session_v2 WHERE id = ?",
  ].join(" "),
  children: "SELECT id FROM session_v2 WHERE parent_id = ? ORDER BY time_created, id",
  messages: "SELECT id, type, seq, data FROM session_message WHERE session_id = ? ORDER BY seq ASC",
  parts: [
    "SELECT message_id, ordinal, type, data FROM session_part",
    "WHERE session_id = ? ORDER BY message_id ASC, ordinal ASC",
  ].join(" "),
  todos: [
    "SELECT content, status, priority, position, time_created, time_updated",
    "FROM todo WHERE session_id = ? ORDER BY position ASC",
  ].join(" "),
} as const;

/** The small slice of `node:sqlite` this server build needs. @types/node@20 predates it. */
interface SqliteStatement {
  get(...parameters: unknown[]): Record<string, unknown> | undefined;
  all(...parameters: unknown[]): Record<string, unknown>[];
  iterate(...parameters: unknown[]): Iterable<Record<string, unknown>>;
  run(...parameters: unknown[]): unknown;
}

interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
}

interface SqliteModule {
  DatabaseSync: new (
    location: string,
    options?: { readOnly?: boolean; enableForeignKeyConstraints?: boolean },
  ) => SqliteDatabase;
}

let sqliteModule: SqliteModule | undefined;

function sqlite(): SqliteModule {
  sqliteModule ??= createRequire(import.meta.url)("node:sqlite") as SqliteModule;
  return sqliteModule;
}

export interface OpenCodeStorageLocation {
  dataHome: string;
  database: string;
}

export interface SharedTodo {
  content: string;
  status: string;
  priority: string;
  position: number;
  timeCreated: number;
  timeUpdated: number;
}

export interface SharedSession {
  info: SessionInfo;
  messages: SessionMessageInfo[];
  children: string[];
  todos: SharedTodo[];
  bytes: number;
}

export interface ReadSharedSessionInput {
  sessionId: string;
  sessionDatabase: string;
  /** Total conversation bytes, including parts, that this migration may read. */
  maxBytes: number;
  /** Wall-clock deadline for the whole read. */
  deadline: number;
  now?: () => number;
}

export class SharedSessionTooLargeError extends Error {
  readonly name = "SharedSessionTooLargeError";
  constructor(
    readonly bytes: number,
    readonly limit: number,
  ) {
    super(`OpenCode conversation is ${bytes} bytes, over the ${limit}-byte migration limit`);
  }
}

export class SharedSessionReadError extends Error {
  readonly name: string = "SharedSessionReadError";
}

export class SharedSessionMissingError extends SharedSessionReadError {
  readonly name = "SharedSessionMissingError";
  constructor() {
    super("Session is absent from shared storage");
  }
}

function jsonText(value: unknown, field: string): unknown {
  if (typeof value !== "string")
    throw new SharedSessionReadError(`OpenCode ${field} is not JSON text`);
  try {
    return JSON.parse(value) as unknown;
  } catch (error) {
    throw new SharedSessionReadError(`OpenCode ${field} is not valid JSON`, { cause: error });
  }
}

function optionalJson(value: unknown, field: string): unknown {
  return value === null || value === undefined ? undefined : jsonText(value, field);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function number(value: unknown, fallback = 0): number {
  if (typeof value === "bigint") return Number(value);
  return typeof value === "number" ? value : fallback;
}

function optionalNumber(value: unknown): number | undefined {
  return value === null || value === undefined ? undefined : number(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Mirrors OpenCode 2.4.1 `session/info.ts` for the columns this migration copies. */
function sessionInfo(row: Record<string, unknown>): SessionInfo {
  const model = record(optionalJson(row.model, "session model"));
  const metadata = record(optionalJson(row.metadata, "session metadata"));
  const permissions = optionalJson(row.permission, "session permissions");
  const fork = optionalJson(row.fork_boundary, "session fork boundary");
  const revert = optionalJson(row.revert, "session revert");
  return {
    id: String(row.id),
    ...(text(row.parent_id) ? { parentID: String(row.parent_id) } : {}),
    ...(text(row.fork_session_id) && record(fork)
      ? {
          fork: {
            sessionID: String(row.fork_session_id),
            boundary: fork as NonNullable<SessionInfo["fork"]>["boundary"],
          },
        }
      : {}),
    projectID: String(row.project_id),
    ...(text(row.agent) ? { agent: String(row.agent) } : {}),
    ...(model
      ? {
          model: {
            id: String(model.id),
            providerID: String(model.providerID),
            ...(text(model.variant) ? { variant: String(model.variant) } : {}),
          },
        }
      : {}),
    cost: number(row.cost),
    tokens: {
      input: number(row.tokens_input),
      output: number(row.tokens_output),
      reasoning: number(row.tokens_reasoning),
      cache: { read: number(row.tokens_cache_read), write: number(row.tokens_cache_write) },
    },
    ...(text(row.idle_outcome)
      ? { outcome: String(row.idle_outcome) as NonNullable<SessionInfo["outcome"]> }
      : {}),
    time: {
      created: number(row.time_created),
      updated: number(row.time_updated),
      ...(optionalNumber(row.time_busy) !== undefined
        ? { busy: optionalNumber(row.time_busy) as number }
        : {}),
      ...(optionalNumber(row.time_idle) !== undefined
        ? { idle: optionalNumber(row.time_idle) as number }
        : {}),
      ...(optionalNumber(row.time_viewed) !== undefined
        ? { viewed: optionalNumber(row.time_viewed) as number }
        : {}),
      ...(optionalNumber(row.time_archived) !== undefined
        ? { archived: optionalNumber(row.time_archived) as number }
        : {}),
    },
    ...(text(row.title) ? { title: String(row.title) } : {}),
    location: { directory: String(row.directory) },
    ...(text(row.path) ? { subpath: String(row.path) } : {}),
    ...(metadata ? { metadata: metadata as SessionInfo["metadata"] } : {}),
    ...(permissions ? { permissions: permissions as SessionInfo["permissions"] } : {}),
    ...(revert ? { revert: upgradeRevert(record(revert)) as SessionInfo["revert"] } : {}),
  };
}

/** The storage decoder OpenCode applies before export. */
function upgradeRevert(value: Record<string, unknown> | undefined): unknown {
  if (!value || !Array.isArray(value.files)) return value;
  const legacy = value.files.some((file) => record(file)?.path !== undefined);
  if (!legacy) return value;
  return {
    ...value,
    ...(value.diff !== undefined ? { diff: undefined } : {}),
    files: value.files.flatMap((file) => {
      const row = record(file);
      if (!row) return [];
      return [
        {
          file: String(row.path ?? row.file),
          status: row.status,
          additions: row.additions,
          deletions: row.deletions,
          patch: row.patch,
        },
      ];
    }),
  };
}

// Copied from OpenCode 2.4.1 packages/schema/src/session-legacy.ts. The shared store keeps
// Copyright (c) 2025 opencode. MIT License: legal/licenses/opencode-MIT.txt
// whichever shape a row was written with, so a migration has to upgrade it before import.
function rename(value: Record<string, unknown>, from: string, to: string) {
  if (!(from in value)) return value;
  const { [from]: moved, ...rest } = value;
  return to in rest ? rest : { ...rest, [to]: moved };
}

function upgradePart(value: unknown): unknown {
  const part = record(value);
  if (!part) return value;
  if (part.type === "text" || part.type === "reasoning") return rename(part, "state", "native");
  if (part.type === "tool") {
    const { providerResultState, ...rest } = rename(part, "providerState", "native");
    if (!record(providerResultState)) return rest;
    return {
      ...rest,
      native: {
        ...record(rest.native),
        ...(providerResultState as Record<string, unknown>),
      },
    };
  }
  return part;
}

function upgradeMessage(type: string, value: Record<string, unknown>): Record<string, unknown> {
  if (type === "assistant") {
    const upgraded = rename(value, "providerState", "native");
    if (!Array.isArray(upgraded.content)) return upgraded;
    return { ...upgraded, content: upgraded.content.map(upgradePart) };
  }
  if (type !== "compaction") return value;
  let upgraded = rename(value, "providerState", "native");
  const { providerContext, recent, ...rest } = upgraded;
  if (
    record(providerContext) &&
    Array.isArray((providerContext as Record<string, unknown>).messages)
  ) {
    upgraded = {
      ...rest,
      native: { messages: (providerContext as Record<string, unknown>).messages },
    };
  } else {
    upgraded = rest;
  }
  if (typeof recent !== "string" || recent.length === 0) return upgraded;
  return { ...upgraded, metadata: { recent, ...record(upgraded.metadata) } };
}

function settled(type: string, data: Record<string, unknown>): boolean {
  if (type === "assistant") return record(data.time)?.completed !== undefined;
  if (type === "shell" || type === "compaction") return data.status !== "running";
  return true;
}

export function readSharedSession(input: ReadSharedSessionInput): SharedSession {
  const now = input.now ?? Date.now;
  let database: SqliteDatabase | undefined;
  try {
    database = new (sqlite().DatabaseSync)(input.sessionDatabase, { readOnly: true });
    // Belt and braces: the connection refuses writes even if a later statement tries one.
    database.exec("PRAGMA query_only = ON");
    database.exec("PRAGMA busy_timeout = 5000");
    const session = database.prepare(SHARED_SESSION_SQL.session).get(input.sessionId) as
      | Record<string, unknown>
      | undefined;
    if (!session) throw new SharedSessionMissingError();
    const info = sessionInfo(session);

    let bytes = 0;
    const budget = (size: number) => {
      bytes += size;
      if (bytes > input.maxBytes) throw new SharedSessionTooLargeError(bytes, input.maxBytes);
      if (now() > input.deadline) throw new SharedSessionReadError("Shared storage read timed out");
    };

    const tables = new Set(
      database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .flatMap((row) => (typeof row.name === "string" ? [row.name] : [])),
    );
    const parts = new Map<string, unknown[]>();
    for (const row of tables.has("session_part")
      ? database.prepare(SHARED_SESSION_SQL.parts).iterate(input.sessionId)
      : []) {
      if (typeof row.data !== "string") continue;
      budget(Buffer.byteLength(row.data, "utf8"));
      const decoded = JSON.parse(row.data) as unknown;
      const part = upgradePart({ ...record(decoded), type: String(row.type) });
      const list = parts.get(String(row.message_id)) ?? [];
      list.push(part);
      parts.set(String(row.message_id), list);
    }

    const messages: SessionMessageInfo[] = [];
    for (const row of database.prepare(SHARED_SESSION_SQL.messages).iterate(input.sessionId)) {
      if (typeof row.data !== "string")
        throw new SharedSessionReadError("OpenCode message is not JSON");
      budget(Buffer.byteLength(row.data, "utf8"));
      const decoded = record(JSON.parse(row.data) as unknown);
      if (!decoded) throw new SharedSessionReadError("OpenCode message is not an object");
      const type = String(row.type);
      const data = upgradeMessage(type, decoded);
      const ownParts = parts.get(String(row.id));
      const content =
        type === "assistant" && ownParts?.length
          ? [...ownParts, ...(Array.isArray(data.content) ? data.content : [])]
          : data.content;
      if (!settled(type, data)) continue;
      messages.push({
        ...data,
        ...(content !== undefined ? { content } : {}),
        id: String(row.id),
        type,
      } as SessionMessageInfo);
    }

    const todos: SharedTodo[] = (
      tables.has("todo") ? database.prepare(SHARED_SESSION_SQL.todos).all(input.sessionId) : []
    ).map((row) => ({
      content: String(row.content),
      status: String(row.status),
      priority: String(row.priority ?? ""),
      position: number(row.position),
      timeCreated: number(row.time_created),
      timeUpdated: number(row.time_updated),
    }));

    const children = database
      .prepare(SHARED_SESSION_SQL.children)
      .all(input.sessionId)
      .flatMap((row) => (text(row.id) ? [String(row.id)] : []));

    return { info, messages, children, todos, bytes };
  } finally {
    database?.close();
  }
}

/**
 * Copies only the conversation's todo rows into the private store. OpenCode's transfer format
 * carries messages and session state, not todos, and the private store is the only writable one.
 */
export function writePrivateTodos(
  databasePath: string,
  sessionId: string,
  todos: readonly SharedTodo[],
): void {
  if (todos.length === 0) return;
  let database: SqliteDatabase | undefined;
  try {
    database = new (sqlite().DatabaseSync)(databasePath);
    database.exec("PRAGMA busy_timeout = 5000");
    const table = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'todo'")
      .get();
    if (!table) return;
    database.exec("BEGIN IMMEDIATE");
    try {
      const statement = database.prepare(
        "INSERT OR REPLACE INTO todo (session_id, content, status, priority, position, time_created, time_updated) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      for (const todo of todos)
        statement.run(
          sessionId,
          todo.content,
          todo.status,
          todo.priority,
          todo.position,
          todo.timeCreated,
          todo.timeUpdated,
        );
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  } finally {
    database?.close();
  }
}
