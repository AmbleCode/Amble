import { createHash, randomUUID } from "node:crypto";
import { constants, renameSync } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  SongConnectionTargetSchema,
  type SongConnectionTarget,
} from "@getpaseo/protocol/song-connections";
import {
  BotsConnectionsError,
  type BotsConnectionsPersistence,
  type BotsConnectionsState,
} from "./contracts.js";

const MAX_BYTES = 32 * 1024 * 1024;
/** A single host service owns this metadata directory. Paths never come from clients. */
export class FileBotsConnectionsPersistence implements BotsConnectionsPersistence {
  constructor(private readonly directory: string) {}
  private file(ownerId: string) {
    if (!ownerId || ownerId.length > 512) throw new BotsConnectionsError("SONG_CONNECTIONS_DENIED");
    return path.join(this.directory, `${createHash("sha256").update(ownerId).digest("hex")}.json`);
  }
  private reservationFile(ownerId: string, agentId: string) {
    this.file(ownerId);
    if (!agentId || agentId.length > 120) throw new BotsConnectionsError("SONG_CONNECTIONS_DENIED");
    return path.join(
      this.directory,
      `managed-${createHash("sha256")
        .update(JSON.stringify([ownerId, agentId]))
        .digest("hex")}.json`,
    );
  }
  private async directoryExists(create: boolean) {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new BotsConnectionsError("SONG_CONNECTIONS_UNAVAILABLE");
      return true;
    } catch (error) {
      if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }
  async load(ownerId: string): Promise<unknown | null> {
    const file = this.file(ownerId);
    if (!(await this.directoryExists(false))) return null;
    try {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        throw new Error("invalid file");
      const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.size > MAX_BYTES) throw new Error("invalid file");
        const buffer = Buffer.alloc(current.size + 1);
        let size = 0;
        while (size < buffer.length) {
          const part = await handle.read(buffer, size, buffer.length - size, size);
          if (!part.bytesRead) break;
          size += part.bytesRead;
        }
        if (size > current.size) throw new Error("file changed");
        return JSON.parse(buffer.subarray(0, size).toString("utf8"));
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsConnectionsError("SONG_CONNECTIONS_UNAVAILABLE");
    }
  }
  async save(ownerId: string, state: BotsConnectionsState, assertCurrent?: () => void) {
    const file = this.file(ownerId);
    const bytes = JSON.stringify(state);
    if (Buffer.byteLength(bytes) > MAX_BYTES)
      throw new BotsConnectionsError("SONG_CONNECTIONS_LIMIT");
    await this.directoryExists(true);
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    let guardedFailure: { error: unknown } | undefined;
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (assertCurrent) {
        // All staging/flush/close awaits are complete. No task can revoke between this
        // retained host fence and the atomic replacement on the same JavaScript turn.
        assertCurrent();
        renameSync(temporary, file);
      } else {
        await rename(temporary, file);
      }
    } catch (error) {
      if (!assertCurrent) throw error;
      guardedFailure = { error };
    } finally {
      if (guardedFailure) {
        // Retain the original check/IO uncertainty if cleanup also fails; still try cleanup.
        try {
          await rm(temporary, { force: true });
        } catch {
          /* original failure wins */
        }
      } else {
        await rm(temporary, { force: true });
      }
    }
    if (guardedFailure) throw guardedFailure.error;
  }
  async loadReservation(ownerId: string, agentId: string): Promise<SongConnectionTarget | null> {
    const target = this.reservationFile(ownerId, agentId);
    if (!(await this.directoryExists(false))) return null;
    try {
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16384)
        throw new Error("invalid reservation");
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const bytes = Buffer.alloc(16385);
        let size = 0;
        while (size < bytes.length) {
          const read = await handle.read(bytes, size, bytes.length - size, size);
          if (!read.bytesRead) break;
          size += read.bytesRead;
        }
        if (size > 16384) throw new Error("invalid reservation");
        const parsed = SongConnectionTargetSchema.parse(
          JSON.parse(bytes.subarray(0, size).toString("utf8")),
        );
        if (parsed.agentId !== agentId) throw new Error("invalid reservation");
        return parsed;
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsConnectionsError("SONG_CONNECTIONS_UNAVAILABLE");
    }
  }
  async reserve(ownerId: string, target: SongConnectionTarget) {
    const parsed = SongConnectionTargetSchema.parse(target);
    const existing = await this.loadReservation(ownerId, target.agentId);
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(parsed))
        throw new BotsConnectionsError("SONG_CONNECTIONS_CONFLICT");
      return;
    }
    await this.directoryExists(true);
    try {
      const handle = await open(this.reservationFile(ownerId, target.agentId), "wx", 0o600);
      try {
        await handle.writeFile(JSON.stringify(parsed), "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST")
        throw new BotsConnectionsError("SONG_CONNECTIONS_UNAVAILABLE");
      const raced = await this.loadReservation(ownerId, target.agentId);
      if (JSON.stringify(raced) !== JSON.stringify(parsed))
        throw new BotsConnectionsError("SONG_CONNECTIONS_CONFLICT");
    }
  }
}
