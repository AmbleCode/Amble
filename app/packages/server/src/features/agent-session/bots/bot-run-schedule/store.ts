import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BotRunScheduleSettingsSchema } from "@getpaseo/protocol/bots";
import type { BotRunSchedulePersistence, BotRunSchedules } from "./service.js";

const MAX_BYTES = 128 * 1024;
const FileSchema = z.strictObject({
  version: z.literal(1),
  schedules: z.record(z.string().min(1).max(120), BotRunScheduleSettingsSchema),
});

/** Each Bot's run schedule on one computer, at `<paseoHome>/bot/bots/run-schedules.json`. */
export class FileBotRunScheduleStore implements BotRunSchedulePersistence {
  constructor(private readonly directory: string) {}

  async load(): Promise<BotRunSchedules> {
    const target = path.join(this.directory, "run-schedules.json");
    let handle;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new Error("SONG_RUN_SCHEDULE_UNAVAILABLE");
      handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
    try {
      return FileSchema.parse(JSON.parse(await handle.readFile("utf8"))).schedules;
    } finally {
      await handle.close();
    }
  }

  async save(schedules: BotRunSchedules, assertCurrent: () => void): Promise<void> {
    const bytes = JSON.stringify(FileSchema.parse({ version: 1, schedules }));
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
      await rename(temporary, path.join(this.directory, "run-schedules.json"));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
