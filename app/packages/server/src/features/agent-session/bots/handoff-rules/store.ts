import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BotHandoffRuleSchema } from "@getpaseo/protocol/bot-handoff-rules";
import type { BotHandoffRulePersistence, BotHandoffRules } from "./service.js";

const MAX_BYTES = 2 * 1024 * 1024;
const FILE = "handoff-rules.json";
const FileSchema = z.strictObject({
  version: z.literal(1),
  rules: z.record(z.string().min(1).max(120), BotHandoffRuleSchema),
});

/** Each Bot's "Can hand work to" rule on one computer, at `<paseoHome>/bot/bots/handoff-rules.json`. */
export class FileBotHandoffRuleStore implements BotHandoffRulePersistence {
  constructor(private readonly directory: string) {}

  async load(): Promise<BotHandoffRules> {
    const target = path.join(this.directory, FILE);
    let handle;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new Error("BOT_HANDOFF_RULES_UNAVAILABLE");
      handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
    try {
      return FileSchema.parse(JSON.parse(await handle.readFile("utf8"))).rules;
    } finally {
      await handle.close();
    }
  }

  async save(rules: BotHandoffRules, assertCurrent: () => void): Promise<void> {
    const bytes = JSON.stringify(FileSchema.parse({ version: 1, rules }));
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
