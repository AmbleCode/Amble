import {
  createExplorerEntry,
  deleteExplorerEntry,
  getExplorerFileVersion,
  listDirectoryEntries,
  writeExplorerFile,
} from "../../../server/file-explorer/service.js";
import { isDeveloperSourcePath } from "../../../server/file-explorer/developer-source-policy.js";
import type { HarnessToolDefinition } from "../../../server/agent/providers/remote/harness/vendor-client.js";
import type { HarnessWorkspaceToolResult } from "../../../server/agent/providers/remote/harness/workspace-tools.js";

/**
 * New-file creation for a remote model's tool loop.
 *
 * The execution host owns the files, so this reuses the same project filesystem
 * gateway the explorer's own "New file" action uses instead of touching the
 * filesystem directly. The write gateway only ever edits a file that already
 * exists, so a create is a short gateway sequence:
 *
 * 1. Missing parent directories are created one segment at a time, each through
 *    the gateway's own directory create, so a model can add a file to a path it
 *    is also building.
 * 2. `createExplorerEntry` creates the file with an exclusive open, so an
 *    existing file is never overwritten and a lost race fails instead of
 *    clobbering another writer's work.
 * 3. `writeExplorerFile` fills it through the revision-checked write path, so
 *    the content lands atomically, is authorized again immediately before the
 *    rename, and is observed like any other host write.
 *
 * The path policy is the same one every other remote gateway tool applies: text
 * source files only, no secrets, no `.env`, no traversal, no symlinked escape.
 * A failure at any step removes the file and any directory this call created,
 * and a created directory is only removed while it is still empty, so a denied
 * or failed create never destroys someone else's work.
 */

/** Named to match the shared managed-provider write tools, not `create_file`. */
export const REMOTE_CREATE_FILE_TOOL_NAME = "write_file";

/** Deep paths are refused rather than created segment by segment without bound. */
export const REMOTE_CREATE_MAX_NEW_DIRECTORIES = 8;

export const REMOTE_CREATE_FILE_TOOL: HarnessToolDefinition = {
  name: REMOTE_CREATE_FILE_TOOL_NAME,
  description:
    "Create a new UTF-8 source file, and any missing parent directories, through the host file gateway. Fails when the file already exists; use edit_file to change an existing file.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "Workspace-relative path of the new file." },
      content: { type: "string", description: "Full contents of the new file." },
    },
    required: ["path", "content"],
  },
};

export interface RemoteCreateFileOptions {
  root: string;
  relativePath: string;
  content: string;
  /** Re-checked by the write gateway immediately before the rename. */
  authorizeWrite?: () => Promise<boolean>;
  /** Route liveness, checked before and after every gateway step. */
  assertActive?: () => void;
}

function splitParent(relativePath: string): { parentPath: string; name: string } {
  const separator = relativePath.lastIndexOf("/");
  if (separator < 0) return { parentPath: ".", name: relativePath };
  return {
    parentPath: relativePath.slice(0, separator) || ".",
    name: relativePath.slice(separator + 1),
  };
}

function parentChain(parentPath: string): string[] {
  if (parentPath === "." || parentPath === "") return [];
  const segments = parentPath.split("/");
  return segments.map((_, index) => segments.slice(0, index + 1).join("/"));
}

/** Reject anything the remote gateway's other tools would refuse to touch. */
export function assertCreatableRemotePath(relativePath: string): void {
  if (!isDeveloperSourcePath(relativePath)) throw new Error("DEVELOPER_SOURCE_DENIED");
  if (!splitParent(relativePath).name) throw new Error("A file name is required.");
  for (const directory of parentChain(splitParent(relativePath).parentPath)) {
    if (!isDeveloperSourcePath(directory, true)) throw new Error("DEVELOPER_SOURCE_DENIED");
  }
}

async function isEmptyDirectory(root: string, relativePath: string): Promise<boolean> {
  const listing = await listDirectoryEntries({ root, relativePath });
  return listing.entries.length === 0;
}

/** Remove only what this call created: the file, then directories still empty. */
async function rollback(
  root: string,
  filePath: string,
  createdDirectories: string[],
): Promise<void> {
  await deleteExplorerEntry({ root, relativePath: filePath }).catch(() => undefined);
  for (const directory of [...createdDirectories].toReversed()) {
    if (await isEmptyDirectory(root, directory).catch(() => false)) {
      await deleteExplorerEntry({ root, relativePath: directory }).catch(() => undefined);
    }
  }
}

async function createMissingDirectories(
  root: string,
  parentPath: string,
  assertActive: (() => void) | undefined,
): Promise<string[]> {
  const created: string[] = [];
  for (const directory of parentChain(parentPath)) {
    assertActive?.();
    const result = await createExplorerEntry({
      root,
      parentPath: directory.includes("/") ? directory.slice(0, directory.lastIndexOf("/")) : ".",
      name: directory.slice(directory.lastIndexOf("/") + 1),
      kind: "directory",
    });
    // A concurrent writer or a pre-existing directory is not this call's to fix.
    if (result.status === "ok") created.push(result.path);
    else if (!result.error.includes("already exists")) {
      await rollback(root, directory, created);
      throw new Error(result.error);
    }
  }
  return created;
}

export async function createRemoteGatewayFile(
  options: RemoteCreateFileOptions,
): Promise<HarnessWorkspaceToolResult> {
  const { root, relativePath } = options;
  assertCreatableRemotePath(relativePath);
  const { parentPath, name } = splitParent(relativePath);
  options.assertActive?.();
  const createdDirectories = await createMissingDirectories(root, parentPath, options.assertActive);
  if (createdDirectories.length > REMOTE_CREATE_MAX_NEW_DIRECTORIES) {
    await rollback(root, createdDirectories[0], createdDirectories.slice(1));
    throw new Error("The new file's path is too deeply nested.");
  }
  const created = await createExplorerEntry({ root, parentPath, name, kind: "file" });
  if (created.status !== "ok") {
    await rollback(root, createdDirectories[0] ?? ".", createdDirectories);
    throw new Error(created.error.includes("already exists") ? "FILE_EXISTS" : created.error);
  }
  options.assertActive?.();
  try {
    const version = await getExplorerFileVersion({ root, relativePath: created.path });
    if (version.status !== "ready") throw new Error("FILE_CREATE_CONFLICT");
    options.assertActive?.();
    const written = await writeExplorerFile({
      root,
      relativePath: created.path,
      content: options.content,
      expectedModifiedAt: version.modifiedAt,
      expectedRevision: version.revision,
      ...(options.authorizeWrite
        ? {
            authorizeWrite: async () => {
              options.assertActive?.();
              const allowed = await options.authorizeWrite!();
              options.assertActive?.();
              return allowed;
            },
          }
        : {}),
    });
    if (written.status !== "written") {
      throw new Error(
        written.status === "conflict" ? "File changed before it was written" : written.error,
      );
    }
    return {
      content: `Created ${created.path} with ${options.content.length} characters.`,
      detail: { type: "write", filePath: created.path, content: options.content },
    };
  } catch (error) {
    await rollback(root, created.path, createdDirectories);
    throw error;
  }
}
