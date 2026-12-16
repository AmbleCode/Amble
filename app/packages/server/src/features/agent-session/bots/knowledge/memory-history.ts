import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BotsKnowledgeError } from "./contracts.js";

export const BotsMemorySnapshotSchema = z.strictObject({
  title: z.string().max(160),
  text: z.string().max(4000),
  enabled: z.boolean(),
  deleted: z.boolean(),
});
export type BotsMemorySnapshot = z.infer<typeof BotsMemorySnapshotSchema>;
export const BotsMemoryHistoryEntrySchema = z.strictObject({
  id: z.string().min(1).max(120),
  dotId: z.string().min(1).max(120),
  memoryId: z.string().min(1).max(200),
  actor: z.enum(["owner", "bot"]),
  action: z.enum(["create", "edit", "delete", "approve"]),
  at: z.number(),
  before: BotsMemorySnapshotSchema.nullable(),
  after: BotsMemorySnapshotSchema.nullable(),
  undoneAt: z.number().nullable(),
});
export type BotsMemoryHistoryEntry = z.infer<typeof BotsMemoryHistoryEntrySchema>;
export const BotsMemoryHistoryStateSchema = z.strictObject({
  version: z.literal(1),
  entries: z.array(BotsMemoryHistoryEntrySchema).max(200),
});
export type BotsMemoryHistoryState = z.infer<typeof BotsMemoryHistoryStateSchema>;
export const BOT_MEMORY_HISTORY_CAP = 200;

export interface BotsMemoryHistoryPersistence {
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, state: BotsMemoryHistoryState): Promise<void>;
}
export const emptyMemoryHistory = (): BotsMemoryHistoryState => ({ version: 1, entries: [] });
export const memorySnapshotOf = (memory: BotsMemorySnapshot): BotsMemorySnapshot => ({
  title: memory.title,
  text: memory.text,
  enabled: memory.enabled,
  deleted: memory.deleted,
});
export const sameMemorySnapshot = (a: BotsMemorySnapshot, b: BotsMemorySnapshot) =>
  a.title === b.title &&
  a.text === b.text &&
  a.enabled === b.enabled &&
  a.deleted === b.deleted;

const MAX_BYTES = 2 * 1024 * 1024;
const unavailable = () => new BotsKnowledgeError("BOT_KNOWLEDGE_UNAVAILABLE");

/** Owner-scoped journal kept outside the Bot's reach, beside knowledge persistence. */
export class FileBotsMemoryHistoryPersistence implements BotsMemoryHistoryPersistence {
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
  async save(ownerId: string, state: BotsMemoryHistoryState): Promise<void> {
    const file = this.file(ownerId);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
