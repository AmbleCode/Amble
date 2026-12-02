import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { standingAllowed, type BotsActionKind } from "../approval-order/index.js";

/**
 * Standing answers to "Allow this connection action": for this conversation, or always.
 *
 * Answering a card: a conversation answer covers the same
 * Bot, the same tool and the same server, ends when turned off or the conversation goes, and does
 * not reach another Bot or tool. "Always allow here" is saved and survives a restart.
 *
 * Authority: only `BotsConnectionsService` calls `grant`, and only from the Owner-checked
 * `decide_action` path. A model, tool or Viewer request cannot reach it. Only `delete`, `send` and
 * `post` kinds are accepted (`standingAllowed`); `pay`, `share`, `credential_change` and `other`
 * are refused here as well as at the service, so the store cannot be filled with them.
 *
 * Binding: a grant names the server's configuration revision and the tool's input-schema hash, so a
 * changed server or tool asks again (fail closed). Conversation grants live in memory only: a host
 * restart ends them. The always list lives in its own file so it never changes the connections
 * state schema that earlier releases read.
 */
export type BotsStandingScope = "conversation" | "always";

export interface BotsStandingKey {
  agentId: string;
  dotId: string;
  serverName: string;
  toolName: string;
  configRevision: string;
  /** Hash of the stored input schema, so a changed tool is a different tool. */
  schemaHash: string;
}

const MAX_ALWAYS = 64;
const MAX_CONVERSATION = 128;
const MAX_BYTES = 256 * 1024;

const AlwaysSchema = z.strictObject({
  id: z.string().min(1).max(80),
  dotId: z.string().min(1).max(120),
  serverName: z.string().min(1).max(100),
  toolName: z.string().min(1).max(100),
  configRevision: z.string().min(1).max(128),
  schemaHash: z.string().min(1).max(128),
  kind: z.enum(["delete", "send", "post"]),
  createdAt: z.number().int().nonnegative(),
  /** Optional (ADR-0173): when a run last went through this answer, and that run's audit id. */
  lastUsedAt: z.number().int().nonnegative().optional(),
  lastRunId: z.string().min(1).max(120).optional(),
});
type AlwaysEntry = z.infer<typeof AlwaysSchema>;
const FileSchema = z.strictObject({
  version: z.literal(1),
  always: z.array(AlwaysSchema).max(MAX_ALWAYS),
});

/** What the Owner's list shows for one standing answer. Host-derived; never carries arguments. */
export interface BotsStandingEntry {
  id: string;
  scope: BotsStandingScope;
  serverName: string;
  toolName: string;
  kind: "delete" | "send" | "post";
  createdAt: number;
  lastUsedAt?: number;
  /** The run-audit id of the last run that used it. */
  runId?: string;
}
/** Whose answers a list or a Turn off may reach: this Bot, and for a conversation answer this conversation. */
export interface BotsStandingOwner {
  dotId: string;
  agentId: string;
}
interface ConversationEntry {
  id: string;
  agentId: string;
  dotId: string;
  serverName: string;
  toolName: string;
  kind: "delete" | "send" | "post";
  createdAt: number;
  lastUsedAt: number;
  runId?: string;
}

export const botsSchemaHash = (inputSchema: string) =>
  createHash("sha256").update(inputSchema).digest("hex");

export class BotsStandingError extends Error {
  constructor(readonly code: "SONG_CONNECTIONS_UNAVAILABLE" | "SONG_CONNECTIONS_LIMIT") {
    super(code);
    this.name = "BotsStandingError";
  }
}

export interface BotsStandingPersistence {
  /** Null when nothing was ever saved. Throws when the file cannot be trusted. */
  load(): Promise<unknown | null>;
  save(value: unknown): Promise<void>;
}

/** `<directory>/standing.json`, atomic temp and rename, 0600, symlink refusing. */
export class FileBotsStandingPersistence implements BotsStandingPersistence {
  constructor(private readonly directory: string) {}
  private get file() {
    return path.join(this.directory, "standing.json");
  }
  async load() {
    try {
      const stat = await lstat(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw new Error("bad");
      return JSON.parse(await readFile(this.file, "utf8")) as unknown;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw new BotsStandingError("SONG_CONNECTIONS_UNAVAILABLE");
    }
  }
  async save(value: unknown) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.standing-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
      await rename(temporary, this.file);
    } catch {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw new BotsStandingError("SONG_CONNECTIONS_UNAVAILABLE");
    }
  }
}

export class BotsStandingAnswers {
  private readonly conversation = new Map<string, ConversationEntry>();
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly persistence: BotsStandingPersistence,
    private readonly now: () => number = Date.now,
  ) {}

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private async loadAlways(): Promise<AlwaysEntry[]> {
    const raw = await this.persistence.load();
    if (raw === null) return [];
    const parsed = FileSchema.safeParse(raw);
    // A file that cannot be read is never "no standing answers granted": it is unavailable.
    if (!parsed.success) throw new BotsStandingError("SONG_CONNECTIONS_UNAVAILABLE");
    return parsed.data.always;
  }

  private conversationKey(key: BotsStandingKey) {
    return JSON.stringify([
      key.agentId,
      key.dotId,
      key.serverName,
      key.toolName,
      key.configRevision,
      key.schemaHash,
    ]);
  }

  /** The strongest standing answer that covers this exact action, or null. Never throws open. */
  matches(key: BotsStandingKey): Promise<BotsStandingScope | null> {
    return this.serial(async () => {
      if (this.conversation.has(this.conversationKey(key))) return "conversation";
      try {
        const found = (await this.loadAlways()).some(
          (entry) =>
            entry.dotId === key.dotId &&
            entry.serverName === key.serverName &&
            entry.toolName === key.toolName &&
            entry.configRevision === key.configRevision &&
            entry.schemaHash === key.schemaHash,
        );
        return found ? "always" : null;
      } catch {
        return null;
      }
    });
  }

  /** Records an Owner's answer. Refuses any kind that may not have a standing answer. */
  grant(
    scope: BotsStandingScope,
    key: BotsStandingKey,
    kind: BotsActionKind,
    runId?: string,
  ): Promise<void> {
    return this.serial(async () => {
      if (kind !== "delete" && kind !== "send" && kind !== "post")
        throw new BotsStandingError("SONG_CONNECTIONS_UNAVAILABLE");
      if (!standingAllowed(kind)) throw new BotsStandingError("SONG_CONNECTIONS_UNAVAILABLE");
      if (scope === "conversation") {
        if (this.conversation.size >= MAX_CONVERSATION) {
          const oldest = this.conversation.keys().next().value;
          if (oldest !== undefined) this.conversation.delete(oldest);
        }
        const at = this.now();
        this.conversation.set(this.conversationKey(key), {
          id: randomUUID(),
          agentId: key.agentId,
          dotId: key.dotId,
          serverName: key.serverName,
          toolName: key.toolName,
          kind,
          createdAt: at,
          lastUsedAt: at,
          ...(runId ? { runId } : {}),
        });
        return;
      }
      const always = await this.loadAlways();
      const same = (entry: AlwaysEntry) =>
        entry.dotId === key.dotId &&
        entry.serverName === key.serverName &&
        entry.toolName === key.toolName;
      const rest = always.filter((entry) => !same(entry));
      if (rest.length >= MAX_ALWAYS) throw new BotsStandingError("SONG_CONNECTIONS_LIMIT");
      rest.push({
        id: randomUUID(),
        dotId: key.dotId,
        serverName: key.serverName,
        toolName: key.toolName,
        configRevision: key.configRevision,
        schemaHash: key.schemaHash,
        kind,
        createdAt: this.now(),
        lastUsedAt: this.now(),
        ...(runId ? { lastRunId: runId } : {}),
      });
      await this.persistence.save({ version: 1, always: rest });
    });
  }

  /**
   * The Owner's list for one Bot: its "always" answers and the conversation answers for this
   * conversation. Throws `BotsStandingError` when the saved list cannot be read, so the caller can
   * say "unavailable" instead of showing an empty list.
   */
  list(owner: BotsStandingOwner): Promise<BotsStandingEntry[]> {
    return this.serial(async () => {
      const entries: BotsStandingEntry[] = [];
      for (const entry of this.conversation.values())
        if (entry.dotId === owner.dotId && entry.agentId === owner.agentId)
          entries.push({
            id: entry.id,
            scope: "conversation",
            serverName: entry.serverName,
            toolName: entry.toolName,
            kind: entry.kind,
            createdAt: entry.createdAt,
            lastUsedAt: entry.lastUsedAt,
            ...(entry.runId ? { runId: entry.runId } : {}),
          });
      for (const entry of await this.loadAlways())
        if (entry.dotId === owner.dotId)
          entries.push({
            id: entry.id,
            scope: "always",
            serverName: entry.serverName,
            toolName: entry.toolName,
            kind: entry.kind,
            createdAt: entry.createdAt,
            ...(entry.lastUsedAt !== undefined ? { lastUsedAt: entry.lastUsedAt } : {}),
            ...(entry.lastRunId ? { runId: entry.lastRunId } : {}),
          });
      return entries.sort(
        (a, b) =>
          a.serverName.localeCompare(b.serverName) ||
          a.toolName.localeCompare(b.toolName) ||
          a.scope.localeCompare(b.scope),
      );
    });
  }

  /**
   * Turn one standing answer off (upstream: "Turn off"). Only an answer of this Bot, and for a
   * conversation answer this conversation, can be named; any other id is "not found" and nothing is
   * removed. Returns what was removed, or null.
   */
  revoke(id: string, owner: BotsStandingOwner): Promise<BotsStandingEntry | null> {
    return this.serial(async () => {
      for (const [key, entry] of this.conversation)
        if (entry.id === id) {
          if (entry.dotId !== owner.dotId || entry.agentId !== owner.agentId) return null;
          this.conversation.delete(key);
          return {
            id: entry.id,
            scope: "conversation" as const,
            serverName: entry.serverName,
            toolName: entry.toolName,
            kind: entry.kind,
            createdAt: entry.createdAt,
          };
        }
      const always = await this.loadAlways();
      const found = always.find((entry) => entry.id === id && entry.dotId === owner.dotId);
      if (!found) return null;
      await this.persistence.save({
        version: 1,
        always: always.filter((entry) => entry !== found),
      });
      return {
        id: found.id,
        scope: "always" as const,
        serverName: found.serverName,
        toolName: found.toolName,
        kind: found.kind,
        createdAt: found.createdAt,
      };
    });
  }

  /** A run went through this answer. Best effort: a failed write never stops or fails the run. */
  used(key: BotsStandingKey, scope: BotsStandingScope, runId: string | null): Promise<void> {
    return this.serial(async () => {
      const at = this.now();
      if (scope === "conversation") {
        const entry = this.conversation.get(this.conversationKey(key));
        if (entry) {
          entry.lastUsedAt = at;
          if (runId) entry.runId = runId;
        }
        return;
      }
      try {
        const always = await this.loadAlways();
        const entry = always.find(
          (item) =>
            item.dotId === key.dotId &&
            item.serverName === key.serverName &&
            item.toolName === key.toolName &&
            item.configRevision === key.configRevision &&
            item.schemaHash === key.schemaHash,
        );
        if (!entry) return;
        entry.lastUsedAt = at;
        if (runId) entry.lastRunId = runId;
        await this.persistence.save({ version: 1, always });
      } catch {
        // Not recording a time is harmless; the answer itself is unchanged.
      }
    });
  }

  /**
   * The Owner changed this tool's settings, so its standing answers end. The list's Turn off
   * (`revoke`) removes one answer; this removes all of a tool's.
   */
  clearTool(input: { dotId: string; serverName: string; toolName: string }): Promise<void> {
    return this.serial(async () => {
      for (const key of this.conversation.keys()) {
        const [, dotId, serverName, toolName] = JSON.parse(key) as string[];
        if (dotId === input.dotId && serverName === input.serverName && toolName === input.toolName)
          this.conversation.delete(key);
      }
      const always = await this.loadAlways().catch(() => null);
      if (!always) return;
      const rest = always.filter(
        (entry) =>
          !(
            entry.dotId === input.dotId &&
            entry.serverName === input.serverName &&
            entry.toolName === input.toolName
          ),
      );
      if (rest.length !== always.length) await this.persistence.save({ version: 1, always: rest });
    });
  }

  /** The conversation ended (the Bot's agent was removed or rebound). */
  clearAgent(agentId: string): Promise<void> {
    return this.serial(async () => {
      for (const key of this.conversation.keys())
        if ((JSON.parse(key) as string[])[0] === agentId) this.conversation.delete(key);
    });
  }
}
