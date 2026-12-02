import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  SONG_RUN_AUDIT_MAX_BYTES,
  BotsRunAuditError,
  type BotsRunAuditPersistence,
  type BotsRunAuditState,
} from "./contracts.js";

const FILE_NAME = "audit.json";

/** Daemon-owned sidecar under <paseoHome>/song/audit. A single service owns writes. */
export class FileBotsRunAuditPersistence implements BotsRunAuditPersistence {
  constructor(private readonly directory: string) {}

  private async checkDirectory(create = false): Promise<boolean> {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
      return true;
    } catch (error) {
      if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
    }
  }

  async load(): Promise<unknown | null> {
    if (!(await this.checkDirectory())) return null;
    const target = path.join(this.directory, FILE_NAME);
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > SONG_RUN_AUDIT_MAX_BYTES)
        throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > SONG_RUN_AUDIT_MAX_BYTES)
          throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
        const bytes = Buffer.alloc(current.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!read.bytesRead) break;
          offset += read.bytesRead;
        }
        if (offset > current.size) throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
        const parsed: unknown = JSON.parse(bytes.subarray(0, offset).toString("utf8"));
        if (parsed === null) throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
        return parsed;
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
    }
  }

  async save(state: BotsRunAuditState): Promise<void> {
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > SONG_RUN_AUDIT_MAX_BYTES)
      throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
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
      await rename(temporary, path.join(this.directory, FILE_NAME));
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
