import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { SONG_BOT_LOOK_MAX_LENGTH } from "@getpaseo/protocol/song-bots";
import { BotLookError } from "./service.js";

const MAX_BYTES = 1024;

/**
 * The global Bot look on one computer, at `<paseoHome>/song/bots/look.json`. Writes are atomic
 * (temporary file, fsync, rename) and only a current Owner request can publish. A missing,
 * unreadable, corrupt or oversized file reads as "no look chosen" instead of failing: the stored
 * value is one small word, so there is nothing to repair and the device cache still draws.
 */
export class FileBotLookStore {
  constructor(private readonly directory: string) {}

  private async checkDirectory(create = false) {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new BotLookError("SONG_BOTS_UNAVAILABLE");
      return true;
    } catch (error) {
      if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
      if (error instanceof BotLookError) throw error;
      if (!create) return false;
      throw new BotLookError("SONG_BOTS_UNAVAILABLE");
    }
  }

  async load(): Promise<string | null> {
    try {
      if (!(await this.checkDirectory())) return null;
      const target = path.join(this.directory, "look.json");
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) return null;
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > MAX_BYTES) return null;
        const bytes = Buffer.alloc(current.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!read.bytesRead) break;
          offset += read.bytesRead;
        }
        if (offset > current.size) return null;
        const parsed: unknown = JSON.parse(bytes.subarray(0, offset).toString("utf8"));
        if (typeof parsed !== "object" || parsed === null) return null;
        const record = parsed as { version?: unknown; look?: unknown };
        if (record.version !== 1 || typeof record.look !== "string") return null;
        const look = record.look;
        return look.length >= 1 && look.length <= SONG_BOT_LOOK_MAX_LENGTH ? look : null;
      } finally {
        await handle.close();
      }
    } catch {
      // A read never fails the Bots surface or another computer's look.
      return null;
    }
  }

  async save(look: string, assertCurrent: () => void): Promise<void> {
    if (look.length < 1 || look.length > SONG_BOT_LOOK_MAX_LENGTH)
      throw new BotLookError("SONG_BOTS_INVALID");
    const bytes = JSON.stringify({ version: 1, look });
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
      // A revoked request cannot publish staged bytes after an asynchronous disk write.
      assertCurrent();
      await rename(temporary, path.join(this.directory, "look.json"));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
