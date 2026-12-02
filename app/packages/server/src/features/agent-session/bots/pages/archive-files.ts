import { constants } from "node:fs";
import { link, lstat, mkdir, open, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { BotsPagesError } from "./contracts.js";

/** Private host metadata only. Parts are feature-owned literal names and hashes. */
export class BotsArchiveFiles {
  constructor(private readonly directory: string) {}

  private target(parts: string[]) {
    if (parts.some((part) => !/^[a-z0-9.-]+$/.test(part) || part === "." || part === ".."))
      throw new BotsPagesError("SONG_PAGES_INVALID");
    return path.join(this.directory, ...parts);
  }

  private async flush(target: string) {
    const final = await open(target, "r+");
    try {
      await final.sync();
    } finally {
      await final.close();
    }
    if (process.platform !== "win32") {
      const directory = await open(path.dirname(target), "r");
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    }
  }

  private async parents(parts: string[], create: boolean): Promise<boolean> {
    const directories = [this.directory];
    for (let index = 1; index < parts.length; index++)
      directories.push(this.target(parts.slice(0, index)));
    for (const directory of directories) {
      try {
        if (create) await mkdir(directory, { recursive: true, mode: 0o700 });
        const info = await lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
          throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
      } catch (error) {
        if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw error;
      }
    }
    return true;
  }

  async read(parts: string[], maximum = 1024 * 1024): Promise<unknown | null> {
    const target = this.target(parts);
    if (!(await this.parents(parts, false))) return null;
    try {
      const info = await lstat(target);
      if (!info.isFile() || info.isSymbolicLink() || info.size > maximum)
        throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > maximum)
          throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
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
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsPagesError("SONG_PAGES_UNAVAILABLE");
    }
  }

  async write(parts: string[], value: unknown, immutable = true): Promise<void> {
    const target = this.target(parts);
    const bytes = JSON.stringify(value);
    if (Buffer.byteLength(bytes) > 1024 * 1024) throw new BotsPagesError("SONG_PAGES_LIMIT");
    const previous = await this.read(parts);
    if (previous !== null && isDeepStrictEqual(previous, value)) {
      await this.flush(target);
      return;
    }
    if (immutable && previous !== null) throw new BotsPagesError("SONG_PAGES_CONFLICT");
    await this.parents(parts, true);
    const temporary = path.join(path.dirname(target), `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (immutable) await link(temporary, target);
      else await rename(temporary, target);
      // Flush the final file as well as the prepared bytes before active removal.
      // Windows FlushFileBuffers is the available file durability boundary;
      // POSIX additionally commits the containing directory's new entry.
      await this.flush(target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
