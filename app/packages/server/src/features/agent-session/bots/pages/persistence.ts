import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { BotsPagesError, type BotsPagesPersistence, type BotsPagesState } from "./contracts.js";
import { FileBotsPagesArchive } from "./archive.js";

const MAX_BYTES = 64 * 1024 * 1024;

/** Daemon metadata only. Never reads or writes a supplied project path. One writer owns the directory. */
export class FileBotsPagesPersistence implements BotsPagesPersistence {
  readonly archive: FileBotsPagesArchive;
  constructor(private readonly directory: string) {
    this.archive = new FileBotsPagesArchive(directory);
  }

  private file(ownerId: string) {
    if (!ownerId || ownerId.length > 512) throw new BotsPagesError("SONG_PAGES_DENIED");
    return path.join(this.directory, `${createHash("sha256").update(ownerId).digest("hex")}.json`);
  }

  private async checkDirectory(create = false): Promise<boolean> {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT" && !create) return false;
      throw error;
    }
  }

  private async absent(ownerId: string): Promise<null> {
    // An archive proves this owner already had authoritative active state.
    // A missing active file is recovery failure, not proof that saved pages were deleted.
    const archive = this.file(ownerId).replace(/\.json$/, ".archive");
    try {
      await lstat(archive);
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async load(ownerId: string): Promise<unknown | null> {
    const target = this.file(ownerId);
    if (!(await this.checkDirectory())) return null;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > MAX_BYTES)
          throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
        // Bounded read even if the file grows after stat. Invalid bytes remain untouched.
        const bytes = Buffer.alloc(current.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!read.bytesRead) break;
          offset += read.bytesRead;
        }
        if (offset > current.size) throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
        return JSON.parse(bytes.subarray(0, offset).toString("utf8"));
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return this.absent(ownerId);
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    }
  }

  async save(ownerId: string, state: BotsPagesState): Promise<void> {
    const target = this.file(ownerId);
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > MAX_BYTES) throw new BotsPagesError("SONG_PAGES_LIMIT");
    await this.checkDirectory(true);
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
