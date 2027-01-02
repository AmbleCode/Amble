import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ensurePrivateDirectory } from "../../../../server/private-files.js";

/**
 * The Bots the Owner paused one at a time. Kept beside the runtime state rather than in it, so a
 * host from an earlier release still reads that state. A pause may have an end time, after which the
 * Bot is no longer paused; nothing has to run at that moment. The timed pause follows
 * AtlasOmnia/ruby-for-hermes `core/ruby/controls.py`, MIT; see legal/third-party-notices.txt.
 */
export interface BotPauseStore {
  /** The Bots paused now. A pause whose end time has passed is not listed. */
  list(): Promise<string[]>;
  /** End times of the timed pauses still running. */
  ends(): Promise<Record<string, number>>;
  set(dotId: string, paused: boolean, until?: number): Promise<string[]>;
}

const Saved = z.strictObject({
  version: z.literal(1),
  paused: z.array(z.string().min(1).max(160)).max(2048),
  until: z.record(z.string(), z.number().int().positive()).optional(),
});
type Pauses = z.infer<typeof Saved>;

export class FileBotPauseStore implements BotPauseStore {
  private saved: Promise<Pauses> | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
  ) {}

  private get file() {
    return path.join(this.directory, "paused-bots.json");
  }

  /** A file that exists but cannot be read is an error: a pause must never silently lift. */
  private async read(): Promise<Pauses> {
    try {
      return Saved.parse(JSON.parse(await readFile(this.file, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, paused: [] };
      throw error;
    }
  }

  private load(): Promise<Pauses> {
    this.saved ??= this.read().catch((error: unknown) => {
      this.saved = null;
      throw error;
    });
    return this.saved;
  }

  private running(until: number | undefined) {
    return until === undefined || until > this.now();
  }

  async list(): Promise<string[]> {
    const { paused, until } = await this.load();
    return paused.filter((id) => this.running(until?.[id]));
  }

  async ends(): Promise<Record<string, number>> {
    const { until } = await this.load();
    return Object.fromEntries(Object.entries(until ?? {}).filter(([, at]) => this.running(at)));
  }

  set(dotId: string, paused: boolean, until?: number): Promise<string[]> {
    const next = this.tail.then(async () => {
      const current = (await this.list()).filter((id) => id !== dotId);
      const ends = await this.ends();
      delete ends[dotId];
      if (paused && until !== undefined) ends[dotId] = until;
      const saved = Saved.parse({
        version: 1,
        paused: paused ? [...current, dotId] : current,
        ...(Object.keys(ends).length ? { until: ends } : {}),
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
      this.saved = Promise.resolve(saved);
      return this.list();
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
}
