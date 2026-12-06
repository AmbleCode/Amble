import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ACT_MAX_BOTS,
  ACT_SETTINGS_FILE,
  ActSettingsFileSchema,
  type ActSetting,
} from "./contracts.js";

/**
 * The Owner's per-Bot act settings: `<directory>/settings.json`, 0600, atomic replace. Read fresh on every
 * decision, so a disable or the kill switch is in force for the very next action. A file that cannot be read
 * or does not validate throws, which the decider treats as "not enabled" (ask the Owner).
 */
export class FileActSettingsStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly directory: string) {}
  private get file() {
    return path.join(this.directory, ACT_SETTINGS_FILE);
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }
  private async read(): Promise<Record<string, ActSetting>> {
    try {
      const stat = await lstat(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 256 * 1024)
        throw new Error("unreadable");
      return ActSettingsFileSchema.parse(JSON.parse(await readFile(this.file, "utf8"))).bots;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return {};
      throw new Error("SETTINGS_UNREADABLE", { cause: error });
    }
  }
  private async write(bots: Record<string, ActSetting>) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.settings-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify({ version: 1, bots }), { mode: 0o600, flag: "wx" });
      await rename(temporary, this.file);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }
  get(botId: string): Promise<ActSetting | null> {
    return this.serial(async () => (await this.read())[botId] ?? null);
  }
  put(botId: string, setting: ActSetting): Promise<void> {
    return this.serial(async () => {
      const bots = await this.read();
      if (!bots[botId] && Object.keys(bots).length >= ACT_MAX_BOTS) throw new Error("LIMIT");
      await this.write({ ...bots, [botId]: setting });
    });
  }
  /** Revoke one Bot. A corrupt file is replaced, so a broken store cannot keep a Bot enabled. */
  remove(botId: string): Promise<void> {
    return this.serial(async () => {
      const bots = await this.read().catch(() => ({}) as Record<string, ActSetting>);
      const { [botId]: _removed, ...rest } = bots;
      await this.write(rest);
    });
  }
  /** Kill switch. Replaces the whole file, even a corrupt one. Returns the Bots that were enabled. */
  clear(): Promise<string[]> {
    return this.serial(async () => {
      const bots = await this.read().catch(() => ({}) as Record<string, ActSetting>);
      await this.write({});
      return Object.keys(bots);
    });
  }
}
