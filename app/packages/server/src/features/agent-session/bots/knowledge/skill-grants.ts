import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BotsKnowledgeError } from "./contracts.js";

/**
 * Which installed skills each Bot may use. Nothing is on until the Owner switches it on, and a
 * grant only names a skill: the skill's text always comes from the skill catalog when a turn
 * starts. It lives in its own file so a host from before this feature keeps reading the Bot
 * knowledge file it already understands.
 *
 * Strict on purpose: a file this build cannot read in full is never treated as "none granted" (that
 * would hide the problem) nor as "all granted".
 */
export const BotsSkillGrantsSchema = z.strictObject({
  version: z.literal(1),
  grants: z
    .array(
      z.strictObject({
        dotId: z.string().min(1).max(120),
        skillId: z.string().min(1).max(150),
        projectId: z.string().min(1).max(120).nullable(),
        /** SHA-256 of the skill text the Owner approved. Absent on legacy grants, which need review. */
        approvedDigest: z
          .string()
          .regex(/^[a-f0-9]{64}$/u)
          .optional(),
        /** Words that offer this skill when a chat's first message holds one. None: offered every turn. */
        triggers: z.array(z.string().min(2).max(80)).max(20).optional(),
      }),
    )
    .max(2048),
});
export type BotsSkillGrants = z.infer<typeof BotsSkillGrantsSchema>;

export interface BotsSkillGrantsPersistence {
  /** Null when nothing was ever saved. Throws when the stored value cannot be trusted. */
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, grants: BotsSkillGrants): Promise<void>;
}

export const emptySkillGrants = (): BotsSkillGrants => ({ version: 1, grants: [] });
export const skillContentDigest = (content: string) =>
  createHash("sha256").update(content, "utf8").digest("hex");

const MAX_BYTES = 512 * 1024;
const unavailable = () => new BotsKnowledgeError("BOT_KNOWLEDGE_UNAVAILABLE");

/** `<directory>/<owner digest>.json`, atomic temp and rename, 0600, symlink refusing. */
export class FileBotsSkillGrantsPersistence implements BotsSkillGrantsPersistence {
  constructor(private readonly directory: string) {}
  private file(ownerId: string) {
    if (!ownerId || ownerId.length > 512) throw new BotsKnowledgeError("BOT_KNOWLEDGE_DENIED");
    return path.join(this.directory, `${createHash("sha256").update(ownerId).digest("hex")}.json`);
  }
  async load(ownerId: string): Promise<unknown | null> {
    const file = this.file(ownerId);
    try {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw unavailable();
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw unavailable();
    }
  }
  async save(ownerId: string, grants: BotsSkillGrants): Promise<void> {
    const file = this.file(ownerId);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(grants), { mode: 0o600, flag: "wx" });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

/** Skills the Owner has switched on for one Bot, as `projectId:id` keys (no project: just the id). */
export const storedGrantKey = (row: { skillId: string; projectId: string | null }) =>
  skillGrantKey({ id: row.skillId, projectId: row.projectId });

export const skillGrantKey = (skill: { id: string; projectId?: string | null }) =>
  JSON.stringify([skill.projectId ?? null, skill.id]);

const normalizeText = (text: string) => text.replace(/\s+/gu, " ").trim();

/** Trims, drops empty, short or repeated keywords (case-insensitive) and refuses an oversized list. */
export function cleanSkillTriggers(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const triggers: string[] = [];
  for (const value of raw) {
    const trigger = normalizeText(value);
    const key = trigger.toLowerCase();
    if (trigger.length < 2 || seen.has(key)) continue;
    if (trigger.length > 80) throw new BotsKnowledgeError("BOT_KNOWLEDGE_INVALID");
    seen.add(key);
    triggers.push(trigger);
  }
  if (triggers.length > 20) throw new BotsKnowledgeError("BOT_KNOWLEDGE_INVALID");
  return triggers;
}

/** True when the first message holds one of the keywords (case-insensitive phrase match). */
export function triggersMatch(triggers: readonly string[], firstMessage: string): boolean {
  const message = normalizeText(firstMessage).toLowerCase();
  return !!message && triggers.some((trigger) => message.includes(trigger.toLowerCase()));
}
