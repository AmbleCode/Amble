import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  AgentMemoryPendingSchema,
  AgentMemorySettingsSchema,
  type AgentMemoryBot,
  type AgentMemoryHistoryEntry,
  type AgentMemoryOperation,
  type AgentMemoryPending,
  type AgentMemorySettings,
  type AgentMemoryState,
  type AgentMemoryStore,
  type AgentMemoryTarget,
} from "@getpaseo/protocol/agent-memory";
import { writeFileAtomic, writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { findMemoryThreat } from "./scan.js";

export const ENTRY_DELIMITER = "\n§\n";
export const CHAR_LIMITS: Record<AgentMemoryTarget, number> = { memory: 2200, user: 1375 };
const FILES: Record<AgentMemoryTarget, string> = { memory: "MEMORY.md", user: "USER.md" };
const TARGETS: AgentMemoryTarget[] = ["memory", "user"];
const MAX_PENDING = 50;
const MAX_HISTORY = 30;
const BOT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const DEFAULT_SETTINGS: AgentMemorySettings = {
  memoryEnabled: false,
  userProfileEnabled: false,
  writeApproval: false,
  reviewEnabled: false,
  sessionSearchEnabled: false,
};
// Bots keep their own memory on by default, independent of ordinary-agent switches.
const BOT_DEFAULT_SETTINGS: AgentMemorySettings = {
  memoryEnabled: true,
  userProfileEnabled: true,
  writeApproval: false,
  reviewEnabled: true,
  sessionSearchEnabled: true,
};

// A Bot's own switches, kept beside its notes. Off wins; there is nothing to force on.
const BotSwitchesSchema = z.object({ memory: z.boolean(), review: z.boolean() }).partial();

const HistorySchema = z
  .object({
    id: z.string(),
    target: z.enum(["memory", "user"]),
    at: z.number(),
    actor: z.enum(["owner", "bot", "review"]),
    before: z.string().array(),
    after: z.string().array(),
    undoneAt: z.number().nullable(),
  })
  .array();
type History = z.infer<typeof HistorySchema>;
type Actor = History[number]["actor"];

/** A refusal the caller can act on; the message is shown to the agent or the owner as is. */
export class HostMemoryError extends Error {}

function parseEntries(raw: string): string[] {
  return raw
    .replace(/\r\n/g, "\n")
    .split(ENTRY_DELIMITER)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const sameEntries = (a: string[], b: string[]) =>
  a.join(ENTRY_DELIMITER) === b.join(ENTRY_DELIMITER);

const usedChars = (entries: string[]) => entries.join(ENTRY_DELIMITER).length;

function matchOne(entries: string[], oldText: string): number {
  if (!oldText) throw new HostMemoryError("old_text is required.");
  const matches = entries.flatMap((entry, index) => (entry.includes(oldText) ? [index] : []));
  if (matches.length === 0) throw new HostMemoryError(`No entry matched '${oldText}'.`);
  if (matches.length > 1)
    throw new HostMemoryError(`Several entries matched '${oldText}'. Be more specific.`);
  return matches[0];
}

function checkContent(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) throw new HostMemoryError("Content cannot be empty.");
  if (trimmed.includes("§")) throw new HostMemoryError("Content cannot contain '§'.");
  const threat = findMemoryThreat(trimmed);
  if (threat) throw new HostMemoryError(`Refused: the content looks like ${threat}.`);
  return trimmed;
}

/** Applies every operation to a copy; the size limit is checked on the result only. */
export function applyOperations(
  entries: string[],
  operations: AgentMemoryOperation[],
  limit: number,
): string[] {
  const next = [...entries];
  for (const { action, content = "", oldText = "" } of operations) {
    if (action === "add") {
      const entry = checkContent(content);
      if (!next.includes(entry)) next.push(entry);
    } else if (action === "remove") {
      next.splice(matchOne(next, oldText), 1);
    } else {
      const index = matchOne(next, oldText);
      next[index] = checkContent(next[index].replace(oldText, () => content));
    }
  }
  // Removing from an over-full store (edited by hand) must stay possible.
  if (usedChars(next) > limit && usedChars(next) >= usedChars(entries))
    throw new HostMemoryError(
      `Over the ${limit} character limit (${usedChars(next)}). Shorten or remove entries in the same call, then retry.`,
    );
  return next;
}

async function readText(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * This computer's agent memory: two small text files under `<paseoHome>/memory`, shared by every
 * provider and account. Files are reread on each use so a hand edit is never overwritten.
 */
export class HostMemory {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly bots = new Map<string, HostMemory>();

  /** A Bot's memory keeps its own files and defaults while honoring write approval. */
  constructor(
    private readonly directory: string,
    private readonly settingsDirectory = directory,
    private readonly isBot = false,
  ) {}

  /** The separate memory of one Bot: never the owner's, never another Bot's. */
  forBot(botId: string): HostMemory {
    if (!BOT_ID.test(botId)) throw new HostMemoryError("Unknown Bot.");
    let memory = this.bots.get(botId);
    if (!memory) {
      memory = new HostMemory(
        path.join(this.directory, "bots", botId),
        this.settingsDirectory,
        true,
      );
      this.bots.set(botId, memory);
    }
    return memory;
  }

  /** Bot reset: how many notes there are to move aside. */
  async noteCount(): Promise<number> {
    return (await this.entries("memory")).length + (await this.entries("user")).length;
  }

  /** Bot reset: moves the notes and their history into `destination`. The switches stay. */
  moveNotesAside(destination: string): Promise<void> {
    return this.serialize(async () => {
      await fs.mkdir(destination, { recursive: true, mode: 0o700 });
      for (const name of [FILES.memory, FILES.user, "history.json", "pending.json"])
        try {
          await fs.rename(path.join(this.directory, name), path.join(destination, name));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    });
  }

  /** Conversations from before a reset. Search of past chats leaves them out. */
  async forgottenChats(): Promise<string[]> {
    const raw = await readText(path.join(this.directory, "forgotten-chats.json"));
    return raw ? z.string().array().parse(JSON.parse(raw)) : [];
  }

  forgetChats(agentIds: readonly string[]): Promise<void> {
    return this.serialize(async () => {
      const all = [...new Set([...(await this.forgottenChats()), ...agentIds])];
      await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeJsonFileAtomic(path.join(this.directory, "forgotten-chats.json"), all);
    });
  }

  private async sharedChats(): Promise<string[]> {
    const raw = await readText(path.join(this.settingsDirectory, "shared-chats.json"));
    return raw ? z.string().array().parse(JSON.parse(raw)) : [];
  }

  /** Whether somebody else was ever able to write into the chat. It stays without memory. */
  async wasShared(agentId: string): Promise<boolean> {
    return (await this.sharedChats()).includes(agentId);
  }

  markShared(agentId: string): Promise<void> {
    return this.serialize(async () => {
      const chats = await this.sharedChats();
      if (chats.includes(agentId)) return;
      await fs.mkdir(this.settingsDirectory, { recursive: true, mode: 0o700 });
      await writeJsonFileAtomic(path.join(this.settingsDirectory, "shared-chats.json"), [
        ...chats,
        agentId,
      ]);
    });
  }

  /** Records the name shown for a Bot's memory in Settings. */
  async rememberName(name: string): Promise<void> {
    await this.write("name.txt", name.slice(0, 120));
  }

  private async botStates(): Promise<AgentMemoryBot[]> {
    let ids: string[];
    try {
      ids = await fs.readdir(path.join(this.directory, "bots"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    return Promise.all(
      ids
        .filter((id) => BOT_ID.test(id))
        .sort()
        .map(async (id) => {
          const memory = this.forBot(id);
          const name = await readText(path.join(memory.directory, "name.txt"));
          const notes = {
            id,
            name: name?.trim() || id,
            stores: await Promise.all(TARGETS.map((target) => memory.store(target))),
            pending: await memory.pending(),
          };
          return Object.assign(notes, await memory.botControls());
        }),
    );
  }

  private async botControls() {
    const settings = await this.settings();
    return {
      memoryEnabled: settings.memoryEnabled,
      reviewEnabled: (await this.switches()).review !== false,
      history: await this.historyView(),
    };
  }

  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async write(name: string, text: string): Promise<void> {
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    await writeFileAtomic(path.join(this.directory, name), text);
  }

  private async entries(target: AgentMemoryTarget): Promise<string[]> {
    return parseEntries((await readText(path.join(this.directory, FILES[target]))) ?? "");
  }

  async settings(): Promise<AgentMemorySettings> {
    const raw = await readText(path.join(this.settingsDirectory, "settings.json"));
    const parsed = raw ? AgentMemorySettingsSchema.partial().safeParse(JSON.parse(raw)) : null;
    if (parsed && !parsed.success) throw new HostMemoryError("Memory settings are unreadable.");
    if (this.isBot) {
      const own = await this.switches();
      const memory = own.memory !== false;
      return {
        ...BOT_DEFAULT_SETTINGS,
        memoryEnabled: memory,
        userProfileEnabled: memory,
        reviewEnabled: memory && own.review !== false,
        ...(parsed?.data.writeApproval !== undefined
          ? { writeApproval: parsed.data.writeApproval }
          : {}),
      };
    }
    return { ...DEFAULT_SETTINGS, ...parsed?.data };
  }

  private async switches(): Promise<z.infer<typeof BotSwitchesSchema>> {
    const raw = await readText(path.join(this.directory, "switches.json"));
    if (!raw) return {};
    const parsed = BotSwitchesSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new HostMemoryError("Memory settings are unreadable.");
    return parsed.data;
  }

  /** The owner turns one Bot's memory, or only its look back, off or on again. */
  updateSwitches(change: { memoryEnabled?: boolean; reviewEnabled?: boolean }) {
    return this.serialize(async () => {
      const next = await this.switches();
      if (change.memoryEnabled !== undefined) next.memory = change.memoryEnabled;
      if (change.reviewEnabled !== undefined) next.review = change.reviewEnabled;
      await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeJsonFileAtomic(path.join(this.directory, "switches.json"), next);
    });
  }

  private async history(): Promise<History> {
    const raw = await readText(path.join(this.directory, "history.json"));
    if (!raw) return [];
    const parsed = HistorySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new HostMemoryError("Memory history is unreadable.");
    return parsed.data;
  }

  private saveHistory(rows: History): Promise<void> {
    return writeJsonFileAtomic(path.join(this.directory, "history.json"), rows);
  }

  private async historyView(): Promise<AgentMemoryHistoryEntry[]> {
    const current = {
      memory: await this.entries("memory"),
      user: await this.entries("user"),
    };
    return (await this.history()).toReversed().map((row) => ({
      id: row.id,
      target: row.target,
      at: row.at,
      actor: row.actor,
      added: row.after.filter((entry) => !row.before.includes(entry)),
      removed: row.before.filter((entry) => !row.after.includes(entry)),
      undone: row.undoneAt !== null,
      canUndo: row.undoneAt === null && sameEntries(current[row.target], row.after),
    }));
  }

  /** Puts a Bot's notes back as they were before one change, if nothing has touched them since. */
  undo(historyId: string) {
    return this.serialize(async () => {
      const rows = await this.history();
      const row = rows.find((item) => item.id === historyId);
      if (!row || row.undoneAt !== null)
        throw new HostMemoryError("That change can no longer be undone.");
      if (!sameEntries(await this.entries(row.target), row.after))
        throw new HostMemoryError("The notes changed since. Undo the newer change first.");
      await this.write(FILES[row.target], row.before.join(ENTRY_DELIMITER));
      row.undoneAt = Date.now();
      await this.saveHistory(rows);
    });
  }

  private async pending(): Promise<AgentMemoryPending[]> {
    const raw = await readText(path.join(this.directory, "pending.json"));
    return raw ? AgentMemoryPendingSchema.array().parse(JSON.parse(raw)) : [];
  }

  private savePending(rows: AgentMemoryPending[]): Promise<void> {
    return writeJsonFileAtomic(path.join(this.directory, "pending.json"), rows);
  }

  private async store(target: AgentMemoryTarget): Promise<AgentMemoryStore> {
    const entries = await this.entries(target);
    return { target, entries, usedChars: usedChars(entries), limitChars: CHAR_LIMITS[target] };
  }

  async state(): Promise<AgentMemoryState> {
    return {
      settings: await this.settings(),
      stores: await Promise.all(TARGETS.map((target) => this.store(target))),
      pending: await this.pending(),
      bots: await this.botStates(),
    };
  }

  private async apply(target: AgentMemoryTarget, operations: AgentMemoryOperation[], actor: Actor) {
    const before = await this.entries(target);
    const after = applyOperations(before, operations, CHAR_LIMITS[target]);
    await this.write(FILES[target], after.join(ENTRY_DELIMITER));
    if (!this.isBot || sameEntries(before, after)) return;
    // Deleting a password must delete it: no copy of anything the screening refuses is kept.
    if ([...before, ...after].some((entry) => findMemoryThreat(entry))) return;
    const row = { id: randomUUID(), target, at: Date.now(), actor, before, after, undoneAt: null };
    await this.saveHistory([...(await this.history()), row].slice(-MAX_HISTORY));
  }

  /** An agent's write: saved at once, or queued when the owner asked to approve writes. */
  agentWrite(
    target: AgentMemoryTarget,
    operations: AgentMemoryOperation[],
    source: "bot" | "review" = "bot",
  ) {
    return this.serialize(async () => {
      const settings = await this.settings();
      const enabled = target === "user" ? settings.userProfileEnabled : settings.memoryEnabled;
      if (!enabled) throw new HostMemoryError("The owner turned this memory off.");
      if (operations.length === 0) throw new HostMemoryError("No operations were given.");
      if (!settings.writeApproval) {
        await this.apply(target, operations, source);
        return { status: "saved" as const, store: await this.store(target) };
      }
      // Fail now on anything that could never apply, so the agent can correct itself.
      applyOperations(await this.entries(target), operations, CHAR_LIMITS[target]);
      const rows = await this.pending();
      if (rows.length >= MAX_PENDING)
        throw new HostMemoryError("Too many writes are already waiting for the owner.");
      await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
      await this.savePending([
        ...rows,
        {
          id: randomUUID(),
          target,
          operations,
          createdAt: Date.now(),
          ...(source === "review" ? { review: true } : {}),
        },
      ]);
      return { status: "waiting_for_owner" as const, store: await this.store(target) };
    });
  }

  /** The owner's own edit: never queued and allowed while a store is turned off. */
  ownerWrite(target: AgentMemoryTarget, operation: AgentMemoryOperation) {
    return this.serialize(() => this.apply(target, [operation], "owner"));
  }

  decide(pendingId: string, approve: boolean) {
    return this.serialize(async () => {
      const rows = await this.pending();
      const row = rows.find((item) => item.id === pendingId);
      if (!row) throw new HostMemoryError("That change is no longer waiting.");
      if (approve) await this.apply(row.target, row.operations, row.review ? "review" : "bot");
      await this.savePending(rows.filter((item) => item.id !== pendingId));
    });
  }

  updateSettings(change: Partial<AgentMemorySettings>) {
    return this.serialize(async () => {
      const next = { ...(await this.settings()), ...change };
      await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeJsonFileAtomic(path.join(this.directory, "settings.json"), next);
    });
  }
}
