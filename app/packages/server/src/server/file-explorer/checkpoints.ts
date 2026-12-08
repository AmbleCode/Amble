import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  FileCheckpointSchema,
  type FileCheckpointRequest,
  type FileCheckpointResult,
} from "@getpaseo/protocol/file-checkpoints";
import {
  assertDeveloperSourceAccess,
  readExplorerFile,
  writeExplorerFile,
  type WriteFileParams,
} from "./service.js";
import { isDeveloperSourcePath, DEVELOPER_SOURCE_MAX_BYTES } from "./developer-source-policy.js";
import { expandUserPath } from "../path-utils.js";

const RecordSchema = FileCheckpointSchema.extend({
  content: z.string().max(DEVELOPER_SOURCE_MAX_BYTES),
});
const HistorySchema = z.object({
  root: z.string(),
  path: z.string(),
  records: z.array(RecordSchema).max(20),
});
type History = z.infer<typeof HistorySchema>;
const mutations = new Map<string, Promise<unknown>>();
const MAX_HISTORY_BYTES = 4 * 1024 * 1024;
// Earlier versions capped records rather than JSON bytes. Permit a bounded read
// of their worst-case escaped contents, then compact on the next capture.
const MAX_RECOVERABLE_HISTORY_BYTES = 16 * 1024 * 1024;

function checkpointPath(root: string, requestedPath: string): string {
  const normalized = requestedPath.split(path.sep).join("/");
  // Do not let absolute-path normalization erase traversal or excluded segments.
  if (normalized.split("/").some((segment) => segment === "." || segment === ".."))
    return normalized;
  return path.isAbsolute(requestedPath)
    ? path.relative(expandUserPath(root), requestedPath).split(path.sep).join("/")
    : normalized;
}

export class FileCheckpoints {
  constructor(private readonly home: string) {}

  private async identity(root: string, relativePath: string) {
    relativePath = checkpointPath(root, relativePath);
    await assertDeveloperSourceAccess({ root, relativePath });
    const canonicalRoot = await fs.realpath(expandUserPath(root));
    let segmentPath = canonicalRoot;
    for (const segment of relativePath.split("/")) {
      segmentPath = path.join(segmentPath, segment);
      const stat = await fs.lstat(segmentPath);
      if (stat.isSymbolicLink() || (stat.isFile() && stat.nlink !== 1))
        throw new Error("FILE_CHECKPOINT_DENIED");
    }
    const hash = createHash("sha256")
      .update(JSON.stringify([canonicalRoot, relativePath]))
      .digest("hex");
    const directory = path.join(this.home, "file-checkpoints");
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    if ((await fs.lstat(directory)).isSymbolicLink()) throw new Error("FILE_CHECKPOINT_DENIED");
    return { root: canonicalRoot, path: relativePath, file: path.join(directory, `${hash}.json`) };
  }

  private async read(identity: { root: string; path: string; file: string }): Promise<History> {
    let stat;
    try {
      stat = await fs.lstat(identity.file);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return { root: identity.root, path: identity.path, records: [] };
      throw error;
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_RECOVERABLE_HISTORY_BYTES)
      throw new Error("FILE_CHECKPOINT_UNAVAILABLE");
    const history = HistorySchema.parse(JSON.parse(await fs.readFile(identity.file, "utf8")));
    if (history.root !== identity.root || history.path !== identity.path)
      throw new Error("FILE_CHECKPOINT_DENIED");
    return history;
  }

  private async commit(
    identity: { root: string; path: string; file: string },
    content: string,
    action: "milestone" | "before-save" | "before-restore",
    authorize: () => Promise<boolean>,
  ) {
    if (!(await authorize())) throw new Error("FILE_CHECKPOINT_DENIED");
    const history = await this.read(identity);
    const checkpoint = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      action,
      size: Buffer.byteLength(content),
      validation: "not-run" as const,
    };
    history.records = [{ ...checkpoint, content }, ...history.records].slice(0, 20);
    let serialized = JSON.stringify(history);
    while (Buffer.byteLength(serialized) > MAX_HISTORY_BYTES && history.records.length > 1) {
      history.records.pop();
      serialized = JSON.stringify(history);
    }
    if (Buffer.byteLength(serialized) > MAX_HISTORY_BYTES)
      throw new Error("FILE_CHECKPOINT_STORAGE_FAILED");
    const temporary = identity.file + "." + randomUUID() + ".tmp";
    try {
      const handle = await fs.open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(serialized);
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (!(await authorize())) throw new Error("FILE_CHECKPOINT_DENIED");
      await fs.rename(temporary, identity.file);
    } finally {
      await fs.unlink(temporary).catch(() => undefined);
    }
    return checkpoint;
  }

  private async capture(
    root: string,
    relativePath: string,
    content: string,
    action: "milestone" | "before-save" | "before-restore",
    authorize: () => Promise<boolean> = async () => true,
  ) {
    if (Buffer.byteLength(content) > DEVELOPER_SOURCE_MAX_BYTES)
      throw new Error("FILE_CHECKPOINT_DENIED");
    const identity = await this.identity(root, relativePath);
    const previous = mutations.get(identity.file) ?? Promise.resolve();
    const operation = previous
      .catch(() => undefined)
      .then(() => this.commit(identity, content, action, authorize));
    mutations.set(identity.file, operation);
    try {
      return await operation;
    } finally {
      if (mutations.get(identity.file) === operation) mutations.delete(identity.file);
    }
  }

  async write(input: WriteFileParams) {
    // Full-owner files excluded from checkpoint storage retain the existing write behavior.
    if (
      !isDeveloperSourcePath(checkpointPath(input.root, input.relativePath)) ||
      Buffer.byteLength(input.content) > DEVELOPER_SOURCE_MAX_BYTES
    )
      return writeExplorerFile(input);
    return writeExplorerFile({
      ...input,
      beforeWrite: async (current) => {
        if (Buffer.byteLength(current.content) <= DEVELOPER_SOURCE_MAX_BYTES) {
          try {
            await this.capture(
              input.root,
              input.relativePath,
              current.content,
              "before-save",
              input.authorizeWrite,
            );
          } catch (error) {
            // A refused target (for example a symlink) is a denial, not a storage fault.
            if (error instanceof Error && error.message === "FILE_CHECKPOINT_DENIED") throw error;
            throw new Error("FILE_CHECKPOINT_STORAGE_FAILED", { cause: error });
          }
        }
      },
    });
  }

  async execute(
    request: FileCheckpointRequest,
    authorize: () => Promise<boolean>,
  ): Promise<FileCheckpointResult> {
    try {
      if (!(await authorize())) return { status: "error", code: "FILE_CHECKPOINT_DENIED" };
      const identity = await this.identity(request.cwd, request.path);
      const operation = request.operation;
      if (operation.action === "list") {
        const history = await this.read(identity);
        return {
          status: "listed",
          checkpoints: history.records.map(({ content: _, ...metadata }) => metadata),
        };
      }
      if (operation.action === "create") {
        const file = await readExplorerFile({ root: request.cwd, relativePath: request.path });
        if (file.revision !== operation.expectedRevision) return { status: "conflict" };
        if (file.kind !== "text" || file.content === undefined || !(await authorize()))
          return { status: "error", code: "FILE_CHECKPOINT_DENIED" };
        return {
          status: "created",
          checkpoint: await this.capture(
            request.cwd,
            request.path,
            file.content,
            "milestone",
            authorize,
          ),
        };
      }
      const history = await this.read(identity);
      const checkpoint = history.records.find((entry) => entry.id === operation.checkpointId);
      if (!checkpoint) return { status: "error", code: "FILE_CHECKPOINT_UNAVAILABLE" };
      if (operation.action === "read") {
        const { content, ...metadata } = checkpoint;
        return { status: "read", checkpoint: metadata, content };
      }
      const result = await writeExplorerFile({
        root: request.cwd,
        relativePath: request.path,
        content: checkpoint.content,
        expectedModifiedAt: "",
        expectedRevision: operation.expectedRevision,
        authorizeWrite: authorize,
        beforeWrite: async (current) => {
          await this.capture(
            request.cwd,
            request.path,
            current.content,
            "before-restore",
            authorize,
          );
        },
      });
      if (result.status === "written") return { ...result, status: "restored" };
      if (result.status === "conflict") return { status: "conflict" };
      return { status: "error", code: "FILE_CHECKPOINT_STORAGE_FAILED" };
    } catch {
      return { status: "error", code: "FILE_CHECKPOINT_UNAVAILABLE" };
    }
  }
}
