import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { ensurePrivateDirectory } from "../../../../server/private-files.js";
import {
  BotsRuntimeError,
  BotsRuntimeFenceSchema,
  BotsRuntimeStateSchema,
  type BotsRuntimeFence,
  type BotsRuntimePersistence,
  type BotsRuntimeState,
} from "./contracts.js";

const MAX_BYTES = 1024 * 1024;

/** Single-writer private host store. Invalid bytes and links fail closed. */
export class FileBotsRuntimePersistence implements BotsRuntimePersistence {
  constructor(private readonly directory: string) {}
  private file(ownerId: string, kind: "state" | "fence") {
    if (!ownerId || ownerId.length > 512) throw new BotsRuntimeError("SONG_RUNTIME_INVALID");
    const digest = createHash("sha256").update(ownerId).digest("hex");
    return path.join(this.directory, `${digest}.${kind}.json`);
  }
  private async read(ownerId: string, kind: "state" | "fence") {
    let fd: number | undefined;
    try {
      const directory = lstatSync(this.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("directory");
      const file = this.file(ownerId, kind);
      const before = lstatSync(file);
      if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_BYTES)
        throw new Error("bounds");
      fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const stat = fstatSync(fd);
      if (
        !stat.isFile() ||
        stat.size > MAX_BYTES ||
        stat.ino !== before.ino ||
        stat.dev !== before.dev
      )
        throw new Error("changed");
      const bytes = Buffer.alloc(MAX_BYTES + 1);
      let size = 0;
      while (size < bytes.length) {
        const read = readSync(fd, bytes, size, bytes.length - size, size);
        if (!read) break;
        size += read;
      }
      if (size > MAX_BYTES) throw new Error("bounds");
      const raw: unknown = JSON.parse(bytes.subarray(0, size).toString("utf8"));
      return kind === "state"
        ? BotsRuntimeStateSchema.parse(raw)
        : BotsRuntimeFenceSchema.parse(raw);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsRuntimeError("SONG_RUNTIME_UNAVAILABLE");
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
  private async write(ownerId: string, kind: "state" | "fence", value: unknown) {
    const serialized = JSON.stringify(
      kind === "state" ? BotsRuntimeStateSchema.parse(value) : BotsRuntimeFenceSchema.parse(value),
    );
    if (Buffer.byteLength(serialized) > MAX_BYTES) throw new BotsRuntimeError("SONG_RUNTIME_LIMIT");
    const file = this.file(ownerId, kind);
    let temporary: string | undefined;
    let fd: number | undefined;
    try {
      ensurePrivateDirectory(this.directory);
      const directory = lstatSync(this.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("directory");
      // Read before replacing: never erase corrupt bytes or follow an existing link.
      await this.read(ownerId, kind);
      temporary = path.join(this.directory, `.runtime-${process.pid}-${randomUUID()}`);
      fd = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
      writeFileSync(fd, serialized, "utf8");
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      renameSync(temporary, file);
      temporary = undefined;
    } catch {
      throw new BotsRuntimeError("SONG_RUNTIME_UNAVAILABLE");
    } finally {
      if (fd !== undefined) closeSync(fd);
      if (temporary) rmSync(temporary, { force: true });
    }
  }
  load(ownerId: string) {
    return this.read(ownerId, "state");
  }
  loadFence(ownerId: string) {
    return this.read(ownerId, "fence");
  }
  save(ownerId: string, state: BotsRuntimeState) {
    return this.write(ownerId, "state", state);
  }
  async fence(ownerId: string, fence: BotsRuntimeFence) {
    const existing = await this.loadFence(ownerId);
    if (
      existing &&
      (existing.revision > fence.revision ||
        (existing.revision === fence.revision &&
          JSON.stringify(existing) !== JSON.stringify(fence)))
    )
      throw new BotsRuntimeError("SONG_RUNTIME_CONFLICT");
    return this.write(ownerId, "fence", fence);
  }
}
