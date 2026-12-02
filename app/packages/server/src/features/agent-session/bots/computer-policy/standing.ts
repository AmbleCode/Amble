import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { standingAllowed, type BotsActionKind } from "../approval-order/action-kind.js";

/**
 * The Owner's "Always allow here" answers for Bot computer actions (ADR-0160, Part A item 4).
 *
 * A saved answer names one Bot, one page host, one browser verb and one action kind, and the policy
 * revision it was given at. It is not a computer rule: a rule may allow any matching page, while
 * this covers the exact host and verb the Owner answered. A changed policy revision makes it stale
 * and the next action asks again. Only `delete`, `send` and `post` may have one; `pay`, `share`,
 * `credential_change` and `other` are refused here as well as in the precedence order.
 *
 * The store is its own versioned file so it never changes the computer-policy schema an older
 * release reads, and a failed read is "unavailable", never "no answers granted".
 */
const MAX_ALWAYS = 64;
const MAX_BYTES = 256 * 1024;

const EntrySchema = z.strictObject({
  id: z.string().min(1).max(80),
  agentId: z.string().min(1).max(120),
  host: z.string().max(300),
  verb: z.string().min(1).max(40),
  kind: z.enum(["delete", "send", "post"]),
  policyRevision: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
  lastUsedAt: z.number().int().nonnegative().optional(),
  runId: z.string().min(1).max(120).optional(),
});
type Entry = z.infer<typeof EntrySchema>;
const FileSchema = z.strictObject({
  version: z.literal(1),
  always: z.array(EntrySchema).max(MAX_ALWAYS),
});

export interface BotsComputerStandingKey {
  agentId: string;
  /** Normalized page host; empty for a hostless action. */
  host: string;
  verb: string;
  kind: BotsActionKind;
  policyRevision: number;
}
export interface BotsComputerStandingEntry {
  id: string;
  host: string;
  verb: string;
  kind: "delete" | "send" | "post";
  createdAt: number;
  lastUsedAt?: number;
  runId?: string;
}

export class BotsComputerStandingError extends Error {
  constructor(readonly code: "SONG_COMPUTER_POLICY_UNAVAILABLE" | "SONG_COMPUTER_LIMIT") {
    super(code);
    this.name = "BotsComputerStandingError";
  }
}

export interface BotsComputerStandingPersistence {
  load(): Promise<unknown | null>;
  save(value: unknown): Promise<void>;
}

/** `<directory>/computer-standing.json`, atomic temp and rename, 0600, symlink refusing. */
export class FileBotsComputerStandingPersistence implements BotsComputerStandingPersistence {
  constructor(private readonly directory: string) {}
  private get file() {
    return path.join(this.directory, "computer-standing.json");
  }
  async load() {
    try {
      const stat = await lstat(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw new Error("bad");
      return JSON.parse(await readFile(this.file, "utf8")) as unknown;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw new BotsComputerStandingError("SONG_COMPUTER_POLICY_UNAVAILABLE");
    }
  }
  async save(value: unknown) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.computer-standing-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
      await rename(temporary, this.file);
    } catch {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw new BotsComputerStandingError("SONG_COMPUTER_POLICY_UNAVAILABLE");
    }
  }
}

export class BotsComputerStandingAnswers {
  /** Conversation answers are memory only: a restart ends them, which asks again. */
  private readonly conversation = new Map<string, Entry>();
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly persistence: BotsComputerStandingPersistence,
    private readonly now: () => number = Date.now,
  ) {}

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private async loadAlways(): Promise<Entry[]> {
    const raw = await this.persistence.load();
    if (raw === null) return [];
    const parsed = FileSchema.safeParse(raw);
    if (!parsed.success) throw new BotsComputerStandingError("SONG_COMPUTER_POLICY_UNAVAILABLE");
    return parsed.data.always;
  }

  private conversationKey(key: BotsComputerStandingKey) {
    return JSON.stringify([key.agentId, key.host, key.verb, key.kind, key.policyRevision]);
  }

  private covers(entry: Entry, key: BotsComputerStandingKey) {
    return (
      entry.agentId === key.agentId &&
      entry.host === key.host &&
      entry.verb === key.verb &&
      entry.kind === key.kind &&
      entry.policyRevision === key.policyRevision
    );
  }

  /** The strongest standing answer that covers this exact action, or null. Never throws open. */
  matches(key: BotsComputerStandingKey): Promise<"conversation" | "always" | null> {
    return this.serial(async () => {
      if (this.conversation.has(this.conversationKey(key))) return "conversation";
      try {
        return (await this.loadAlways()).some((entry) => this.covers(entry, key)) ? "always" : null;
      } catch {
        return null;
      }
    });
  }

  /** Records an Owner's answer. Refuses any kind that may not have a standing answer. */
  grant(
    scope: "conversation" | "always",
    key: BotsComputerStandingKey,
    runId?: string,
  ): Promise<void> {
    return this.serial(async () => {
      if (key.kind !== "delete" && key.kind !== "send" && key.kind !== "post")
        throw new BotsComputerStandingError("SONG_COMPUTER_POLICY_UNAVAILABLE");
      if (!standingAllowed(key.kind))
        throw new BotsComputerStandingError("SONG_COMPUTER_POLICY_UNAVAILABLE");
      if (scope === "conversation") {
        this.conversation.set(this.conversationKey(key), {
          id: randomUUID(),
          agentId: key.agentId,
          host: key.host,
          verb: key.verb,
          kind: key.kind,
          policyRevision: key.policyRevision,
          createdAt: this.now(),
          lastUsedAt: this.now(),
          ...(runId ? { runId } : {}),
        });
        return;
      }
      const always = await this.loadAlways();
      const rest = always.filter((entry) => !this.covers(entry, key));
      if (rest.length >= MAX_ALWAYS) throw new BotsComputerStandingError("SONG_COMPUTER_LIMIT");
      rest.push({
        id: randomUUID(),
        agentId: key.agentId,
        host: key.host,
        verb: key.verb,
        kind: key.kind,
        policyRevision: key.policyRevision,
        createdAt: this.now(),
        lastUsedAt: this.now(),
        ...(runId ? { runId } : {}),
      });
      await this.persistence.save({ version: 1, always: rest });
    });
  }

  /** The Owner's list for one Bot: conversation answers for this Bot, then the saved ones. */
  list(agentId: string): Promise<BotsComputerStandingEntry[]> {
    return this.serial(async () => {
      const rows: BotsComputerStandingEntry[] = [];
      for (const entry of this.conversation.values())
        if (entry.agentId === agentId) rows.push(this.display(entry));
      for (const entry of await this.loadAlways())
        if (entry.agentId === agentId) rows.push(this.display(entry));
      return rows.sort(
        (a, b) =>
          a.host.localeCompare(b.host) ||
          a.verb.localeCompare(b.verb) ||
          a.kind.localeCompare(b.kind),
      );
    });
  }

  /** Turn one answer off. Another Bot's id is "not found" and removes nothing. */
  revoke(id: string, agentId: string): Promise<BotsComputerStandingEntry | null> {
    return this.serial(async () => {
      for (const [key, entry] of this.conversation)
        if (entry.id === id) {
          if (entry.agentId !== agentId) return null;
          this.conversation.delete(key);
          return this.display(entry);
        }
      const always = await this.loadAlways();
      const found = always.find((entry) => entry.id === id && entry.agentId === agentId);
      if (!found) return null;
      await this.persistence.save({
        version: 1,
        always: always.filter((entry) => entry !== found),
      });
      return this.display(found);
    });
  }

  /** A run went through this answer. Best effort: a failed write never stops or fails the run. */
  used(key: BotsComputerStandingKey, scope: "conversation" | "always", runId: string | null) {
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
        const entry = always.find((item) => this.covers(item, key));
        if (!entry) return;
        entry.lastUsedAt = at;
        if (runId) entry.runId = runId;
        await this.persistence.save({ version: 1, always });
      } catch {
        // Not recording a time is harmless; the answer itself is unchanged.
      }
    });
  }

  /** The conversation ended (the Bot's agent was removed or rebound). */
  clearAgent(agentId: string): Promise<void> {
    return this.serial(async () => {
      for (const [key, entry] of this.conversation)
        if (entry.agentId === agentId) this.conversation.delete(key);
    });
  }

  /** A policy change ends the answers bound to the old revision, so the next action asks. */
  clearStale(agentId: string, revision: number): Promise<void> {
    return this.serial(async () => {
      for (const [key, entry] of this.conversation)
        if (entry.agentId === agentId && entry.policyRevision !== revision)
          this.conversation.delete(key);
      const always = await this.loadAlways().catch(() => null);
      if (!always) return;
      const rest = always.filter(
        (entry) => entry.agentId !== agentId || entry.policyRevision === revision,
      );
      if (rest.length !== always.length) await this.persistence.save({ version: 1, always: rest });
    });
  }

  private display(entry: Entry): BotsComputerStandingEntry {
    return {
      id: entry.id,
      host: entry.host,
      verb: entry.verb,
      kind: entry.kind,
      createdAt: entry.createdAt,
      ...(entry.lastUsedAt !== undefined ? { lastUsedAt: entry.lastUsedAt } : {}),
      ...(entry.runId ? { runId: entry.runId } : {}),
    };
  }
}
