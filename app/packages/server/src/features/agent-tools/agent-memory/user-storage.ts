import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  AgentMemoryError,
  MemoryProposalStateSchema,
  type MemoryChangePorts,
} from "../../knowledge-and-memory/project-lessons/index.js";
import { UserProfileStateSchema, type UserProfilePersistence } from "./user-profile.js";

/** Private account storage supplied by host composition. It accepts no project path. */
export class FileUserMemoryStorage {
  readonly profile: UserProfilePersistence;
  readonly proposals: NonNullable<MemoryChangePorts["userProposals"]>;
  constructor(private readonly directory: string) {
    this.profile = {
      load: (ownerId) => this.load(ownerId, "profile"),
      save: (ownerId, state, expected, guard) =>
        this.save(ownerId, "profile", state, expected, UserProfileStateSchema, guard),
    };
    this.proposals = {
      load: (ownerId) => this.load(ownerId, "proposals"),
      save: (ownerId, state, expected, guard) =>
        this.save(ownerId, "proposals", state, expected, MemoryProposalStateSchema, guard),
    };
  }
  private file(ownerId: string, kind: "profile" | "proposals"): string {
    if (!ownerId || ownerId.length > 512) throw new AgentMemoryError("DENIED");
    return path.join(
      this.directory,
      `${createHash("sha256").update(ownerId).digest("hex")}.${kind}.json`,
    );
  }
  private async directoryReady(create = false): Promise<boolean> {
    if (create) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new AgentMemoryError("UNAVAILABLE");
      return true;
    } catch (error) {
      if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw new AgentMemoryError("UNAVAILABLE");
    }
  }
  private async load(ownerId: string, kind: "profile" | "proposals"): Promise<unknown | null> {
    const target = this.file(ownerId, kind);
    if (!(await this.directoryReady())) return null;
    try {
      const stat = await lstat(target);
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.nlink !== 1 ||
        stat.size > 2 * 1024 * 1024
      )
        throw new AgentMemoryError("UNAVAILABLE");
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = await handle.stat();
        if (!current.isFile() || current.nlink !== 1 || current.size > 2 * 1024 * 1024)
          throw new AgentMemoryError("UNAVAILABLE");
        const bytes = Buffer.alloc(current.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!read.bytesRead) break;
          offset += read.bytesRead;
        }
        if (offset !== current.size) throw new AgentMemoryError("UNAVAILABLE");
        return JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)),
        );
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new AgentMemoryError("UNAVAILABLE");
    }
  }
  private async save<T extends { revision: number }>(
    ownerId: string,
    kind: "profile" | "proposals",
    state: T,
    expected: number,
    schema: z.ZodType<T>,
    guard: () => Promise<void>,
  ): Promise<void> {
    const target = this.file(ownerId, kind);
    const bytes = JSON.stringify(schema.parse(state));
    if (Buffer.byteLength(bytes) > 2 * 1024 * 1024) throw new AgentMemoryError("LIMIT");
    await this.directoryReady(true);
    let lock: Awaited<ReturnType<typeof open>>;
    try {
      lock = await open(`${target}.lock`, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw new AgentMemoryError("CONFLICT");
      throw new AgentMemoryError("UNAVAILABLE");
    }
    const temporary = path.join(this.directory, `.${randomUUID()}.tmp`);
    try {
      const raw = await this.load(ownerId, kind);
      const previous = raw === null ? null : schema.safeParse(raw);
      if (previous && !previous.success) throw new AgentMemoryError("UNAVAILABLE");
      if ((previous?.data?.revision ?? 0) !== expected || state.revision !== expected + 1)
        throw new AgentMemoryError("CONFLICT");
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      await guard();
      await this.directoryReady();
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
      await lock.close();
      await rm(`${target}.lock`, { force: true });
    }
  }
}
