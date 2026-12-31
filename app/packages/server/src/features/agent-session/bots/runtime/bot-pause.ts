import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ensurePrivateDirectory } from "../../../../server/private-files.js";

/**
 * The Bots the Owner paused one at a time. Kept beside the runtime state rather than in it, so a
 * host from an earlier release still reads that state.
 */
export interface BotPauseStore {
  list(): Promise<string[]>;
  set(dotId: string, paused: boolean): Promise<string[]>;
}

const Saved = z.strictObject({
  version: z.literal(1),
  paused: z.array(z.string().min(1).max(160)).max(2048),
});

export class FileBotPauseStore implements BotPauseStore {
  private paused: Promise<string[]> | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly directory: string) {}

  private get file() {
    return path.join(this.directory, "paused-bots.json");
  }

  /** A file that exists but cannot be read is an error: a pause must never silently lift. */
  private async read(): Promise<string[]> {
    try {
      return Saved.parse(JSON.parse(await readFile(this.file, "utf8"))).paused;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  list(): Promise<string[]> {
    this.paused ??= this.read().catch((error: unknown) => {
      this.paused = null;
      throw error;
    });
    return this.paused;
  }

  set(dotId: string, paused: boolean): Promise<string[]> {
    const next = this.tail.then(async () => {
      const current = (await this.list()).filter((id) => id !== dotId);
      const saved = Saved.parse({ version: 1, paused: paused ? [...current, dotId] : current });
      ensurePrivateDirectory(this.directory);
      const temporary = `${this.file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(saved), { mode: 0o600 });
        await rename(temporary, this.file);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
      this.paused = Promise.resolve(saved.paused);
      return saved.paused;
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
}
