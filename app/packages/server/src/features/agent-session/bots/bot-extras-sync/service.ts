import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  BOT_EXTRAS_ITEM_KEY,
  BotsRequestSchema,
  BotsResultSchema,
  type BotsResult,
} from "@getpaseo/protocol/bots";

/** COMPAT(botExtrasSync): added in 0.2.10. */
export type BotExtrasItems = Record<string, unknown>;
export interface BotExtrasState {
  generation: number;
  items: BotExtrasItems;
}
export interface BotExtrasPersistence {
  /** Empty when nothing was ever saved. Throws when a saved file cannot be read. */
  load(): Promise<BotExtrasState>;
  save(state: BotExtrasState, assertCurrent: () => void): Promise<void>;
}

/** Under the Bots frame limit, so everything kept can always be sent back. */
export const BOT_EXTRAS_MAX_BYTES = 3 * 1024 * 1024;
const ITEM_MAX_BYTES = 256 * 1024;
const ITEM_LIMIT = 8192;
const FILE = "extras.json";
const FileSchema = z.strictObject({
  version: z.literal(1),
  generation: z.number().int().safe().nonnegative(),
  items: z.record(z.string().regex(BOT_EXTRAS_ITEM_KEY), z.unknown()),
});

/** The Owner's Bot extras on one computer, at `<home>/bot/bots/extras.json`. */
export class FileBotExtrasStore implements BotExtrasPersistence {
  constructor(private readonly directory: string) {}

  async load(): Promise<BotExtrasState> {
    const target = path.join(this.directory, FILE);
    let handle;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > BOT_EXTRAS_MAX_BYTES + 1024)
        throw new Error("BOTS_UNAVAILABLE");
      handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { generation: 0, items: {} };
      throw error;
    }
    try {
      const { generation, items } = FileSchema.parse(JSON.parse(await handle.readFile("utf8")));
      return { generation, items };
    } finally {
      await handle.close();
    }
  }

  async save(state: BotExtrasState, assertCurrent: () => void): Promise<void> {
    const bytes = JSON.stringify(FileSchema.parse({ version: 1, ...state }));
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      // A revoked request cannot publish staged bytes after an asynchronous disk write.
      assertCurrent();
      await rename(temporary, path.join(this.directory, FILE));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

class BotExtrasError extends Error {
  readonly code: "BOTS_DENIED" | "BOTS_INVALID" | "BOTS_LIMIT" | "BOTS_UNAVAILABLE";
  constructor(code: BotExtrasError["code"]) {
    super(code);
    this.code = code;
  }
}

function applyChanges(items: BotExtrasItems, changes: BotExtrasItems): BotExtrasItems {
  const next = new Map(Object.entries(items));
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) next.delete(key);
    else {
      if (Buffer.byteLength(JSON.stringify(value) ?? "") > ITEM_MAX_BYTES)
        throw new BotExtrasError("BOTS_LIMIT");
      next.set(key, value);
    }
  }
  const result = Object.fromEntries(next);
  if (next.size > ITEM_LIMIT || Buffer.byteLength(JSON.stringify(result)) > BOT_EXTRAS_MAX_BYTES)
    throw new BotExtrasError("BOTS_LIMIT");
  return result;
}

/**
 * The Owner-only service for the Bot extras. Only the `extras` and `save_extras` actions of
 * `bot.bots.request` reach it, and nothing in it grants a permission or starts anything. A save
 * changes only the items it names, and only when the caller has seen the current generation.
 */
export class BotExtrasSyncService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly persistence: BotExtrasPersistence) {}

  /** The host's own read, for what a Bot is told on a run it starts itself. */
  async current(): Promise<BotExtrasItems> {
    return (await this.persistence.load()).items;
  }

  execute(
    access: { actor: string; current(): boolean } | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<BotsResult> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && !signal?.aborted && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new BotExtrasError("BOTS_DENIED");
    };
    const run = this.tail.then(() => this.answer(input, assertCurrent));
    this.tail = run.catch(() => {});
    return run;
  }

  private async answer(input: unknown, assertCurrent: () => void): Promise<BotsResult> {
    assertCurrent();
    try {
      const parsed = BotsRequestSchema.safeParse(input);
      if (
        !parsed.success ||
        (parsed.data.action !== "extras" && parsed.data.action !== "save_extras")
      )
        throw new BotExtrasError("BOTS_INVALID");
      const request = parsed.data;
      const saved = await this.persistence.load();
      assertCurrent();
      if (request.action === "extras") return BotsResultSchema.parse({ type: "extras", ...saved });
      if (request.expectedGeneration !== saved.generation)
        return BotsResultSchema.parse({ type: "conflict", generation: saved.generation });
      const next = {
        generation: saved.generation + 1,
        items: applyChanges(saved.items, request.changes),
      };
      await this.persistence.save(next, assertCurrent);
      return BotsResultSchema.parse({ type: "extras", ...next });
    } catch (error) {
      if (error instanceof BotExtrasError) throw error;
      throw new BotExtrasError("BOTS_UNAVAILABLE");
    }
  }
}
