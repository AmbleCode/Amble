import { createHash } from "node:crypto";
import {
  readFileSync,
  statSync,
  lstatSync,
  fstatSync,
  readSync,
  openSync,
  writeFileSync,
  fsyncSync,
  closeSync,
  constants,
} from "node:fs";
import path from "node:path";
import {
  ensurePrivateFile,
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../../server/private-files.js";
import {
  MAX_BOT_SLACK_ENROLLMENTS,
  BotsWorkflowsError,
  BotsWorkflowsStateSchema,
  BotsSlackRetirementSchema,
  type BotsSlackRetirement,
  type BotsWorkflowsPersistence,
  type BotsWorkflowsState,
} from "./contracts.js";

/** One host service owns this bounded private store. Corrupt bytes are never reset. */
export class FileBotsWorkflowsPersistence implements BotsWorkflowsPersistence {
  constructor(private readonly directory: string) {}
  private get file() {
    return path.join(this.directory, "state.json");
  }
  async load() {
    try {
      if (statSync(this.file).size > 8 * 1024 * 1024)
        throw new BotsWorkflowsError("BOT_WORKFLOWS_LIMIT");
      ensurePrivateFile(this.file);
      return JSON.parse(readFileSync(this.file, "utf8")) as unknown;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
    }
  }
  async save(state: BotsWorkflowsState) {
    const serialized = JSON.stringify(BotsWorkflowsStateSchema.parse(state));
    if (Buffer.byteLength(serialized) > 8 * 1024 * 1024)
      throw new BotsWorkflowsError("BOT_WORKFLOWS_LIMIT");
    writePrivateFileAtomicSync(this.file, serialized);
  }
  private get handoffFile() {
    return path.join(this.directory, "handoffs.json");
  }
  private handoffs(): Record<string, string> {
    try {
      if (statSync(this.handoffFile).size > 1024 * 1024) return {};
      ensurePrivateFile(this.handoffFile);
      const saved = JSON.parse(readFileSync(this.handoffFile, "utf8")) as unknown;
      return saved && typeof saved === "object" ? (saved as Record<string, string>) : {};
    } catch {
      // Losing a hand-off only means the channel's default Bot answers again.
      return {};
    }
  }
  async loadHandoff(agentId: string) {
    const saved = this.handoffs()[agentId];
    return typeof saved === "string" ? saved : null;
  }
  async saveHandoff(agentId: string, botName: string) {
    const entries = Object.entries(this.handoffs()).filter(([id]) => id !== agentId);
    entries.push([agentId, botName]);
    ensurePrivateDirectory(this.directory);
    writePrivateFileAtomicSync(
      this.handoffFile,
      JSON.stringify(Object.fromEntries(entries.slice(-MAX_BOT_SLACK_ENROLLMENTS))),
    );
  }
  private retirementFile(kind: BotsSlackRetirement["kind"], id: string) {
    if ((kind !== "agent" && kind !== "creation" && kind !== "binding") || !id || id.length > 160)
      throw new BotsWorkflowsError("BOT_WORKFLOWS_INVALID");
    const digest = createHash("sha256")
      .update(JSON.stringify([kind, id]))
      .digest("hex");
    return path.join(this.directory, `retired-${digest}.json`);
  }
  async loadRetirement(kind: BotsSlackRetirement["kind"], id: string) {
    const file = this.retirementFile(kind, id);
    let fd: number | undefined;
    try {
      const directory = lstatSync(this.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("directory");
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) throw new Error("bounds");
      fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const current = fstatSync(fd);
      if (
        !current.isFile() ||
        current.size > 4096 ||
        current.ino !== stat.ino ||
        current.dev !== stat.dev
      )
        throw new Error("file changed");
      const bytes = Buffer.alloc(4097);
      let size = 0;
      while (size < bytes.length) {
        const read = readSync(fd, bytes, size, bytes.length - size, size);
        if (!read) break;
        size += read;
      }
      if (size > 4096) throw new Error("bounds");
      const record = BotsSlackRetirementSchema.parse(
        JSON.parse(bytes.subarray(0, size).toString("utf8")),
      );
      if (record.kind !== kind || record.id !== id) throw new Error("identity");
      return record;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
  async retire(input: BotsSlackRetirement) {
    const record = BotsSlackRetirementSchema.parse(input);
    const existing = await this.loadRetirement(record.kind, record.id);
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(record))
        throw new BotsWorkflowsError("BOT_WORKFLOWS_CONFLICT");
      return;
    }
    ensurePrivateDirectory(this.directory);
    const directory = lstatSync(this.directory);
    if (!directory.isDirectory() || directory.isSymbolicLink())
      throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
    let fd: number | undefined;
    try {
      fd = openSync(
        this.retirementFile(record.kind, record.id),
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
        0o600,
      );
      writeFileSync(fd, JSON.stringify(record), "utf8");
      fsyncSync(fd);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST")
        throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
      const raced = await this.loadRetirement(record.kind, record.id);
      if (JSON.stringify(raced) !== JSON.stringify(record))
        throw new BotsWorkflowsError("BOT_WORKFLOWS_CONFLICT");
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
}
