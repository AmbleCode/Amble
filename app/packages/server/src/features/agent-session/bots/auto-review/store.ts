import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BotAutoReviewTargets } from "@getpaseo/protocol/bot-computer";
import {
  DEFAULT_REVIEW_TARGETS,
  ReviewTargetsFileSchema,
  ReviewGuidanceFileSchema,
  ReviewSettingFileSchema,
  type ReviewGuidance,
  type ReviewSetting,
} from "./contracts.js";

/**
 * The Owner's auto-review setting and guidance: `<directory>/settings.json` and
 * `<directory>/guidance.json`, 0600, atomic replace. Read fresh on every decision, so turning it
 * off or the kill switch applies to the very next action. A missing file is "manual"; a file
 * that cannot be read or does not validate also reads as "manual", never as "enabled".
 *
 * A previous-release settings file (the old per-Bot act file, `{ version, bots }`) has no
 * provider or acknowledgement, so it reads as manual. Nothing enables auto-review by accident.
 */
export class FileReviewStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly directory: string) {}
  private file(name: string) {
    return path.join(this.directory, name);
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }
  private async writeAtomic(name: string, value: unknown) {
    const file = this.file(name);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${name}-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
      await rename(temporary, file);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }
  private async readJson(name: string): Promise<unknown | null> {
    const file = this.file(name);
    try {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) return null;
      return JSON.parse(await readFile(file, "utf8")) as unknown;
    } catch {
      return null;
    }
  }
  setting(): Promise<ReviewSetting | null> {
    return this.serial(async () => {
      const raw = await this.readJson("settings.json");
      const parsed = ReviewSettingFileSchema.safeParse(raw);
      if (!parsed.success) return null;
      return {
        provider: parsed.data.provider,
        model: parsed.data.model,
        guidanceRevision: parsed.data.guidanceRevision,
        enabledAt: parsed.data.enabledAt,
      };
    });
  }
  acknowledgement(): Promise<string | null> {
    return this.serial(async () => {
      const raw = await this.readJson("settings.json");
      const parsed = ReviewSettingFileSchema.safeParse(raw);
      return parsed.success ? parsed.data.acknowledgement : null;
    });
  }
  enable(setting: ReviewSetting, acknowledgement: string): Promise<void> {
    return this.serial(() =>
      this.writeAtomic("settings.json", {
        version: 1,
        provider: setting.provider,
        model: setting.model,
        guidanceRevision: setting.guidanceRevision,
        enabledAt: setting.enabledAt,
        acknowledgement,
      }),
    );
  }
  /** Turn off. A corrupt file is replaced, so a broken store cannot stay enabled. */
  disable(): Promise<void> {
    return this.serial(() => rm(this.file("settings.json"), { force: true }));
  }
  /** Kept apart from `settings.json`, so turning auto-review off keeps these choices. */
  targets(): Promise<BotAutoReviewTargets> {
    return this.serial(async () => {
      const parsed = ReviewTargetsFileSchema.safeParse(await this.readJson("targets.json"));
      if (!parsed.success) return { ...DEFAULT_REVIEW_TARGETS };
      const { actions, nudges, looks, sources } = parsed.data;
      return { actions, nudges, looks, sources };
    });
  }
  saveTargets(targets: BotAutoReviewTargets): Promise<void> {
    return this.serial(() => this.writeAtomic("targets.json", { version: 1, ...targets }));
  }
  guidance(): Promise<ReviewGuidance | null> {
    return this.serial(async () => {
      const raw = await this.readJson("guidance.json");
      const parsed = ReviewGuidanceFileSchema.safeParse(raw);
      return parsed.success ? { text: parsed.data.text, revision: parsed.data.revision } : null;
    });
  }
  saveGuidance(text: string): Promise<ReviewGuidance> {
    return this.serial(async () => {
      const raw = await this.readJson("guidance.json");
      const parsed = ReviewGuidanceFileSchema.safeParse(raw);
      const revision = (parsed.success ? parsed.data.revision : 0) + 1;
      await this.writeAtomic("guidance.json", { version: 1, text, revision });
      return { text, revision };
    });
  }
}
