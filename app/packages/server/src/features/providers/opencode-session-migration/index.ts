import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  isConflictError,
  isSessionNotFoundError,
  type SessionInfo,
  type SessionMessageInfo,
} from "@opencode/client";
import {
  readSharedSession,
  SharedSessionMissingError,
  SharedSessionReadError,
  SharedSessionTooLargeError,
  writePrivateTodos,
  type OpenCodeStorageLocation,
  type SharedSession,
} from "./shared-store.js";

export type { OpenCodeStorageLocation } from "./shared-store.js";

/** A failed migration is retryable; the caller shows a clear continuation message, never a 404. */
export type OpenCodeSessionMigrationReason =
  | "source-unavailable"
  | "source-read-failed"
  | "conversation-too-large"
  | "directory-mismatch"
  | "import-failed"
  | "verification-failed";

export class OpenCodeSessionMigrationError extends Error {
  readonly name = "OpenCodeSessionMigrationError";
  constructor(
    readonly reason: OpenCodeSessionMigrationReason,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/** The OpenCode client methods a migration needs; the v2 client provides them. */
export interface OpenCodeSessionMigrationClient {
  session: {
    import(
      input: {
        info: SessionInfo;
        messages: SessionMessageInfo[];
        location: { directory: string };
      },
      options?: { signal?: AbortSignal },
    ): Promise<SessionInfo>;
    get(input: { sessionID: string }, options?: { signal?: AbortSignal }): Promise<SessionInfo>;
    remove(input: { sessionID: string }, options?: { signal?: AbortSignal }): Promise<unknown>;
  };
  message: {
    list(input: {
      sessionID: string;
      limit?: number;
      order?: "asc" | "desc";
      cursor?: string;
    }): Promise<{ data: SessionMessageInfo[]; cursor: { next?: string | null } }>;
  };
}

export interface MigrationLogger {
  info?: (fields: Record<string, unknown>, message: string) => void;
  warn: (fields: Record<string, unknown>, message: string) => void;
}

export interface MigrateOpenCodeSessionInput {
  sessionId: string;
  cwd: string;
  source: OpenCodeStorageLocation;
  destination: OpenCodeStorageLocation;
  client: OpenCodeSessionMigrationClient;
  logger?: MigrationLogger;
  /** Conversation bytes read from shared storage. 256 MiB keeps one migration bounded. */
  maxBytes?: number;
  deadlineMs?: number;
  maxSessions?: number;
  now?: () => number;
}

export type MigrateOpenCodeSessionResult =
  | { status: "missing" }
  | {
      status: "imported";
      sessions: number;
      messages: number;
      bytes: number;
      durationMs: number;
      alreadyPresent: number;
    };

/** OpenCode keeps its data under `<XDG_DATA_HOME>/opencode` and resolves OPENCODE_DB there. */
export function openCodeStorageLocation(
  env: NodeJS.ProcessEnv,
): OpenCodeStorageLocation | undefined {
  if (env.OPENCODE_DB === ":memory:") return undefined;
  const dataHome = path.resolve(
    env.XDG_DATA_HOME || path.join(homedir(), ".local", "share"),
    "opencode",
  );
  return { dataHome, database: path.resolve(dataHome, env.OPENCODE_DB || "opencode.db") };
}

const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
const DEFAULT_DEADLINE_MS = 60_000;
const DEFAULT_MAX_SESSIONS = 256;

// One OpenCode private database is shared by every key-profile chat in this daemon. Running the
// migrations one at a time avoids two chats importing the same parent/child tree at once.
const running = new Map<string, Promise<unknown>>();

function pathKey(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

async function resolveDatabase(location: OpenCodeStorageLocation): Promise<string | undefined> {
  try {
    const home = await realpath(location.dataHome);
    const database = await realpath(location.database);
    if (!inside(home, database) || !(await stat(database)).isFile()) return undefined;
    return database;
  } catch {
    return undefined;
  }
}

async function resolveDirectory(value: string): Promise<string | undefined> {
  try {
    return await realpath(value);
  } catch {
    return undefined;
  }
}

function sameDirectory(left: string, right: string): boolean {
  return pathKey(left) === pathKey(right);
}

interface StoragePair {
  sourceDatabase: string;
  destinationDatabase: string;
}

async function resolveStorages(
  input: MigrateOpenCodeSessionInput,
): Promise<StoragePair | undefined> {
  if (sameDirectory(input.source.database, input.destination.database)) return undefined;
  const sourceDatabase = await resolveDatabase(input.source);
  if (!sourceDatabase) return undefined;
  const destinationDatabase = await resolveDatabase(input.destination);
  if (!destinationDatabase)
    throw new OpenCodeSessionMigrationError(
      "source-unavailable",
      "Private OpenCode storage is not available",
    );
  if (sameDirectory(sourceDatabase, destinationDatabase)) return undefined;
  return { sourceDatabase, destinationDatabase };
}

function readConversation(
  input: MigrateOpenCodeSessionInput,
  sessionId: string,
  sourceDatabase: string,
  maxBytes: number,
  deadline: number,
): SharedSession {
  try {
    return readSharedSession({
      sessionId,
      sessionDatabase: sourceDatabase,
      maxBytes,
      deadline,
      ...(input.now ? { now: input.now } : {}),
    });
  } catch (error) {
    if (error instanceof SharedSessionMissingError) throw error;
    if (error instanceof SharedSessionTooLargeError)
      throw new OpenCodeSessionMigrationError("conversation-too-large", error.message, {
        cause: error,
      });
    if (error instanceof SharedSessionReadError)
      throw new OpenCodeSessionMigrationError("source-read-failed", error.message, {
        cause: error,
      });
    throw new OpenCodeSessionMigrationError("source-read-failed", "Shared storage read failed", {
      cause: error,
    });
  }
}

function messageIdSet(messages: readonly SessionMessageInfo[]): Set<string> {
  return new Set(messages.map((message) => message.id));
}

async function importedMessages(
  client: OpenCodeSessionMigrationClient,
  sessionId: string,
  expected: number,
): Promise<SessionMessageInfo[]> {
  const result: SessionMessageInfo[] = [];
  let cursor: string | undefined;
  // Read through the expected count plus one page so a destination with later messages still
  // verifies the source prefix without paging the entire session.
  const pages = Math.ceil(expected / 100) + 1;
  for (let page = 0; page < pages; page += 1) {
    const response = await client.message.list({
      sessionID: sessionId,
      ...(cursor ? { cursor } : { order: "asc" }),
      limit: 100,
    });
    result.push(...response.data);
    cursor = response.cursor.next ?? undefined;
    if (!cursor || result.length >= expected) break;
  }
  return result;
}

async function verifyConversation(
  client: OpenCodeSessionMigrationClient,
  data: { info: SessionInfo; messages: SessionMessageInfo[] },
  signal: AbortSignal,
): Promise<void> {
  let info: SessionInfo;
  try {
    info = await client.session.get({ sessionID: data.info.id }, { signal });
  } catch (error) {
    throw new OpenCodeSessionMigrationError(
      "verification-failed",
      "The imported conversation is not readable",
      { cause: error },
    );
  }
  if (
    info.id !== data.info.id ||
    !sameDirectory(info.location.directory, data.info.location.directory)
  )
    throw new OpenCodeSessionMigrationError(
      "verification-failed",
      "The imported conversation does not match its source",
    );
  const expected = messageIdSet(data.messages);
  if (expected.size === 0) return;
  const imported = messageIdSet(await importedMessages(client, data.info.id, data.messages.length));
  for (const id of expected)
    if (!imported.has(id))
      throw new OpenCodeSessionMigrationError(
        "verification-failed",
        "The imported conversation is missing messages",
      );
}

async function importConversation(
  input: MigrateOpenCodeSessionInput,
  data: { info: SessionInfo; messages: SessionMessageInfo[] },
  signal: AbortSignal,
): Promise<boolean> {
  try {
    await input.client.session.import(
      {
        info: data.info,
        messages: data.messages,
        location: { directory: data.info.location.directory },
      },
      { signal },
    );
    return false;
  } catch (error) {
    if (!isConflictError(error))
      throw new OpenCodeSessionMigrationError(
        "import-failed",
        "OpenCode refused the conversation import",
        { cause: error },
      );
    return true;
  }
}

interface TreeResult {
  sessions: number;
  messages: number;
  bytes: number;
  alreadyPresent: number;
}

async function importTree(
  input: MigrateOpenCodeSessionInput,
  root: SharedSession,
  storages: StoragePair,
  signal: AbortSignal,
  maxBytes: number,
  maxSessions: number,
  deadline: number,
  now: () => number,
): Promise<TreeResult> {
  const queue: SharedSession[] = [root];
  const seen = new Set<string>([root.info.id]);
  const pendingTodos: Array<{ sessionId: string; todos: SharedSession["todos"] }> = [];
  const result: TreeResult = { sessions: 0, messages: 0, bytes: 0, alreadyPresent: 0 };
  let rootCreated = false;

  try {
    while (queue.length > 0) {
      const data = queue.shift()!;
      if (result.sessions >= maxSessions)
        throw new OpenCodeSessionMigrationError(
          "import-failed",
          "The conversation has too many child sessions",
        );
      const alreadyPresent = await importConversation(input, data, signal);
      // Mark the root as created before verification: a verification failure must remove the
      // copy this attempt wrote, or the next open would resume an unverified conversation.
      if (data.info.id === root.info.id) rootCreated = !alreadyPresent;
      await verifyConversation(input.client, data, signal);
      result.sessions += 1;
      result.messages += data.messages.length;
      result.bytes += data.bytes;
      if (alreadyPresent) result.alreadyPresent += 1;
      if (data.todos.length > 0) pendingTodos.push({ sessionId: data.info.id, todos: data.todos });
      for (const childId of data.children) {
        if (seen.has(childId) || seen.size >= maxSessions) continue;
        seen.add(childId);
        try {
          queue.push(
            readConversation(
              input,
              childId,
              storages.sourceDatabase,
              Math.max(1, maxBytes - result.bytes),
              deadline,
            ),
          );
        } catch (error) {
          throw error instanceof OpenCodeSessionMigrationError
            ? error
            : new OpenCodeSessionMigrationError(
                "source-read-failed",
                "A child conversation could not be read",
                { cause: error },
              );
        }
      }
      if (now() > deadline)
        throw new OpenCodeSessionMigrationError(
          "source-read-failed",
          "Shared storage read timed out",
        );
    }
    for (const { sessionId, todos } of pendingTodos) {
      try {
        writePrivateTodos(storages.destinationDatabase, sessionId, todos);
      } catch (error) {
        throw new OpenCodeSessionMigrationError(
          "import-failed",
          "The conversation's todos could not be written",
          { cause: error },
        );
      }
    }
    return result;
  } catch (error) {
    // Import is transactional per conversation, but a child failure after the parent would leave
    // a partial tree. Remove the root this attempt created so the chat stays retryable.
    if (rootCreated) {
      try {
        await input.client.session.remove(
          { sessionID: root.info.id },
          { signal: AbortSignal.timeout(10_000) },
        );
      } catch (cleanup) {
        input.logger?.warn(
          { reason: "rollback-failed" },
          "OpenCode session migration could not remove a partial import",
        );
        void cleanup;
      }
    }
    throw error;
  }
}

async function migrate(input: MigrateOpenCodeSessionInput): Promise<MigrateOpenCodeSessionResult> {
  const now = input.now ?? Date.now;
  const started = now();
  const deadline = started + (input.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxSessions = input.maxSessions ?? DEFAULT_MAX_SESSIONS;

  const storages = await resolveStorages(input);
  if (!storages) return { status: "missing" };

  let root: SharedSession;
  try {
    root = readConversation(input, input.sessionId, storages.sourceDatabase, maxBytes, deadline);
  } catch (error) {
    if (error instanceof SharedSessionMissingError) return { status: "missing" };
    throw error;
  }

  const cwd = await resolveDirectory(input.cwd);
  const directory = await resolveDirectory(root.info.location.directory);
  if (!cwd || !directory || !sameDirectory(cwd, directory))
    throw new OpenCodeSessionMigrationError(
      "directory-mismatch",
      "The conversation was saved in a different working directory",
    );

  const signal = AbortSignal.timeout(Math.max(1, deadline - now()));
  const result = await importTree(
    input,
    root,
    storages,
    signal,
    maxBytes,
    maxSessions,
    deadline,
    now,
  );
  input.logger?.info?.(
    { reason: "migrated", ...result, durationMs: now() - started },
    "OpenCode conversation moved into private key storage",
  );
  return { status: "imported", ...result, durationMs: now() - started };
}

/**
 * Moves one key-profile conversation, and the child sessions it owns, from the read-only shared
 * OpenCode store into the private store. Never writes to the shared store and never copies
 * account, credential or auth rows: the import payload is session state and messages only.
 */
export async function migrateOpenCodeDirectKeySession(
  input: MigrateOpenCodeSessionInput,
): Promise<MigrateOpenCodeSessionResult> {
  const key = pathKey(input.destination.database);
  const previous = running.get(key) ?? Promise.resolve();
  const attempt = previous.catch(() => undefined).then(() => migrate(input));
  running.set(key, attempt);
  try {
    return await attempt;
  } finally {
    if (running.get(key) === attempt) running.delete(key);
  }
}

export interface MigrateKeyProfileSessionInput {
  sessionId: string;
  cwd: string;
  configuredEnv: NodeJS.ProcessEnv;
  selectedEnv: NodeJS.ProcessEnv;
  client: OpenCodeSessionMigrationClient;
  logger?: MigrationLogger;
}

/**
 * Resolves the shared and private OpenCode stores for a key-profile chat, then migrates this
 * conversation. Returns "missing" when there is nothing to move, so the caller keeps the existing
 * continuation message.
 */
export async function migrateOpenCodeKeyProfileSession(
  input: MigrateKeyProfileSessionInput,
): Promise<"migrated" | "missing"> {
  const destination = openCodeStorageLocation(input.selectedEnv);
  let source = openCodeStorageLocation(input.configuredEnv);
  // A daemon launched with the key profile's own OPENCODE_DB must not mistake the private store
  // for the shared one. Fall back to the user's ordinary OpenCode location.
  if (source && destination && sameDirectory(source.database, destination.database))
    source = openCodeStorageLocation({
      ...input.configuredEnv,
      XDG_DATA_HOME: "",
      OPENCODE_DB: "",
    });
  if (!destination)
    throw new OpenCodeSessionMigrationError(
      "source-unavailable",
      "Private OpenCode storage is not available",
    );
  if (!source) return "missing";
  try {
    const result = await migrateOpenCodeDirectKeySession({
      sessionId: input.sessionId,
      cwd: input.cwd,
      source,
      destination,
      client: input.client,
      logger: input.logger,
    });
    return result.status === "imported" ? "migrated" : "missing";
  } catch (error) {
    if (error instanceof OpenCodeSessionMigrationError) {
      input.logger?.warn(
        { reason: error.reason },
        "OpenCode key-profile conversation migration failed",
      );
      throw error;
    }
    input.logger?.warn(
      { reason: "unexpected" },
      "OpenCode key-profile conversation migration failed",
    );
    throw new OpenCodeSessionMigrationError("source-read-failed", "Shared storage read failed", {
      cause: error,
    });
  }
}

/** Used by tests and diagnostics without opening the database twice. */
export function isSharedSessionNotFound(value: unknown): boolean {
  return isSessionNotFoundError(value);
}
