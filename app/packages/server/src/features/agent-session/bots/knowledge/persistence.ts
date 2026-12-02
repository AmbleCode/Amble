import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  BotsKnowledgeError,
  type BotsKnowledgePersistence,
  type BotsKnowledgeState,
} from "./contracts.js";

const MAX_BYTES = 16 * 1024 * 1024;
/** Daemon metadata. Supplied project paths and remote device IDs never become paths. */
export class FileBotsKnowledgePersistence implements BotsKnowledgePersistence {
  constructor(private readonly directory: string) {}
  private file(ownerId: string) {
    if (!ownerId || ownerId.length > 512) throw new BotsKnowledgeError("SONG_KNOWLEDGE_DENIED");
    return path.join(this.directory, `${createHash("sha256").update(ownerId).digest("hex")}.json`);
  }
  private async directoryExists(create = false) {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new BotsKnowledgeError("SONG_KNOWLEDGE_UNAVAILABLE");
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT" && !create) return false;
      throw error;
    }
  }
  async load(ownerId: string): Promise<unknown | null> {
    const target = this.file(ownerId);
    if (!(await this.directoryExists())) return null;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new BotsKnowledgeError("SONG_KNOWLEDGE_UNAVAILABLE");
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > MAX_BYTES)
          throw new BotsKnowledgeError("SONG_KNOWLEDGE_UNAVAILABLE");
        const bytes = Buffer.alloc(current.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!read.bytesRead) break;
          offset += read.bytesRead;
        }
        if (offset > current.size) throw new BotsKnowledgeError("SONG_KNOWLEDGE_UNAVAILABLE");
        return JSON.parse(bytes.subarray(0, offset).toString("utf8"));
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsKnowledgeError("SONG_KNOWLEDGE_UNAVAILABLE");
    }
  }
  async save(ownerId: string, state: BotsKnowledgeState) {
    const target = this.file(ownerId);
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > MAX_BYTES) throw new BotsKnowledgeError("SONG_KNOWLEDGE_LIMIT");
    await this.directoryExists(true);
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
