import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BotsKnowledgeError } from "./contracts.js";

/**
 * Which memories the Owner pinned or archived. It lives in its own file so a host from before this
 * feature keeps reading the Bot knowledge file it already understands.
 *
 * An archived memory is also switched off in that knowledge file, so nothing recalls it, here or on
 * an earlier host. It counts as archived only while it stays off: switching it on anywhere is the
 * person taking it back into use.
 */
export const BotsMemoryMarksSchema = z.strictObject({
  version: z.literal(1),
  marks: z
    .array(
      z.strictObject({
        memoryId: z.string().min(1).max(120),
        pinned: z.boolean(),
        /** Null when not archived; otherwise whether it was on, which restoring puts back. */
        archived: z.strictObject({ wasEnabled: z.boolean() }).nullable(),
      }),
    )
    .max(512),
});
export type BotsMemoryMarks = z.infer<typeof BotsMemoryMarksSchema>;

export interface BotsMemoryMarksPersistence {
  /** Null when nothing was ever saved. Throws when the stored value cannot be trusted. */
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, marks: BotsMemoryMarks): Promise<void>;
}

type BotsMemoryMark = BotsMemoryMarks["marks"][number];

/**
 * What a pin or archive request comes to for one memory: the mark to keep, whether the memory stays
 * in use, and whether that is already how things are. A memory counts as archived only while it is
 * off, archiving unpins, and restoring puts its use back as it was.
 */
export function planMemoryMark(
  previous: BotsMemoryMark | undefined,
  memory: { id: string; enabled: boolean },
  change: { pinned?: boolean; archived?: boolean },
) {
  const kept = memory.enabled ? null : (previous?.archived ?? null);
  const was = previous?.pinned ?? false;
  const archived = change.archived ?? !!kept;
  const pinned = change.pinned ?? (change.archived ? false : was);
  const archive = archived ? (kept ?? { wasEnabled: memory.enabled }) : null;
  const restored = kept ? kept.wasEnabled : memory.enabled;
  return {
    mark: { memoryId: memory.id, pinned, archived: archive },
    enabled: archived ? false : restored,
    settled: archived === !!kept && pinned === was,
  };
}

const MAX_BYTES = 256 * 1024;
const unavailable = () => new BotsKnowledgeError("BOT_KNOWLEDGE_UNAVAILABLE");

/** `<directory>/<owner digest>.json`, atomic temp and rename, 0600, symlink refusing. */
export class FileBotsMemoryMarksPersistence implements BotsMemoryMarksPersistence {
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
  async save(ownerId: string, marks: BotsMemoryMarks): Promise<void> {
    const file = this.file(ownerId);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(marks), { mode: 0o600, flag: "wx" });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
