import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { BotNotifyLevelSchema, type BotNotifyLevel } from "@getpaseo/protocol/bot-runtime";
import { z } from "zod";
import { ensurePrivateDirectory } from "../../../../server/private-files.js";

export interface BotNotifyRow {
  dotId: string;
  level: BotNotifyLevel;
}
/** Each Bot's notification level. A Bot with no row notifies for everything. */
export interface BotNotifyStore {
  list(): Promise<BotNotifyRow[]>;
  set(dotId: string, level: BotNotifyLevel): Promise<BotNotifyRow[]>;
}

const Saved = z.strictObject({
  version: z.literal(1),
  levels: z
    .array(z.strictObject({ dotId: z.string().min(1).max(160), level: BotNotifyLevelSchema }))
    .max(2048),
});

export class FileBotNotifyStore implements BotNotifyStore {
  private rows: Promise<BotNotifyRow[]> | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly directory: string) {}

  private get file() {
    return path.join(this.directory, "bot-notify-levels.json");
  }

  private async read(): Promise<BotNotifyRow[]> {
    try {
      return Saved.parse(JSON.parse(await readFile(this.file, "utf8"))).levels;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  list(): Promise<BotNotifyRow[]> {
    this.rows ??= this.read().catch((error: unknown) => {
      this.rows = null;
      throw error;
    });
    return this.rows;
  }

  set(dotId: string, level: BotNotifyLevel): Promise<BotNotifyRow[]> {
    const next = this.tail.then(async () => {
      const others = (await this.list()).filter((row) => row.dotId !== dotId);
      const saved = Saved.parse({
        version: 1,
        levels: level === "all" ? others : [...others, { dotId, level }],
      });
      ensurePrivateDirectory(this.directory);
      const temporary = `${this.file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(saved), { mode: 0o600 });
        await rename(temporary, this.file);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
      this.rows = Promise.resolve(saved.levels);
      return saved.levels;
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
}

/** True when the level keeps this notification from going out. */
export function botNotificationMuted(
  level: BotNotifyLevel,
  reason: "finished" | "error" | "permission",
): boolean {
  return level === "none" || (level === "needsInput" && reason !== "permission");
}
