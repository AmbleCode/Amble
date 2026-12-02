import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  BotsSpecialistsError,
  type BotsSpecialistsPersistence,
  type BotsSpecialistsState,
} from "./contracts.js";

const MAX_BYTES = 32 * 1024 * 1024;
/** Fixed daemon metadata path; never accepts a client-supplied filesystem path. */
export class FileBotsSpecialistsPersistence implements BotsSpecialistsPersistence {
  constructor(private readonly directory: string) {}
  private async directoryReady(create = false) {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error();
      return true;
    } catch (error) {
      if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw new BotsSpecialistsError("SONG_SPECIALISTS_UNAVAILABLE");
    }
  }
  async load(): Promise<unknown | null> {
    if (!(await this.directoryReady())) return null;
    const target = path.join(this.directory, "specialists.json");
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) throw new Error();
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > MAX_BYTES) throw new Error();
        const bytes = Buffer.alloc(current.size + 1);
        let length = 0;
        while (length < bytes.length) {
          const result = await handle.read(bytes, length, bytes.length - length, length);
          if (!result.bytesRead) break;
          length += result.bytesRead;
        }
        if (length > current.size) throw new Error();
        return JSON.parse(bytes.subarray(0, length).toString("utf8"));
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsSpecialistsError("SONG_SPECIALISTS_UNAVAILABLE");
    }
  }
  async save(state: BotsSpecialistsState) {
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > MAX_BYTES)
      throw new BotsSpecialistsError("SONG_SPECIALISTS_LIMIT");
    await this.directoryReady(true);
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, path.join(this.directory, "specialists.json"));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
