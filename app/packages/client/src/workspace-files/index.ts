import type {
  DaemonClient,
  FileExplorerDirectoryPayload,
  FileReadResult,
} from "../daemon-client.js";

export type AmbleProjectFile = FileReadResult;
export type AmbleProjectFileEntry = FileExplorerDirectoryPayload["entries"][number];

export interface AmbleProjectFileScope {
  projectId: string;
  workspaceId: string;
}

export interface AmbleProjectFileReadOptions extends AmbleProjectFileScope {
  path: string;
  /** Defaults to 1 MiB; at most 16 MiB. Oversized files are refused, never truncated. */
  maxBytes?: number;
  requestId?: string;
}

export interface AmbleProjectFileListOptions extends AmbleProjectFileScope {
  path?: string;
  /** Limits returned entries; the existing host gateway owns directory enumeration. */
  maxEntries?: number;
  requestId?: string;
}

export interface AmbleProjectFileActions {
  read(options: AmbleProjectFileReadOptions): Promise<AmbleProjectFile>;
  list(options: AmbleProjectFileListOptions): Promise<{
    path: string;
    entries: AmbleProjectFileEntry[];
    truncated: boolean;
  }>;
}

interface WorkspaceIdentity {
  id: string;
  projectId: string | null;
  workspaceDirectory: string | null;
  archivingAt?: string | null;
}
type FileClient = Pick<DaemonClient, "readFile" | "listDirectory">;
const MAX_BYTES = 16 * 1024 * 1024;

function relativePath(value: string, directory: boolean): string {
  if (directory && (value === "" || value === ".")) return ".";
  const normalized = value.replace(/\\/g, "/");
  if (
    !normalized ||
    normalized.length > 4096 ||
    Array.from(normalized).some((character) => character.charCodeAt(0) < 32 || character === ":") ||
    normalized.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("AMBLE_FILES_PATH_INVALID: Select a relative path inside the workspace.");
  }
  return normalized;
}

function bounded(value: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum)
    throw new Error("AMBLE_FILES_LIMIT_INVALID: Choose a supported positive size limit.");
  return value;
}

/** Reuses the authenticated Explorer RPCs; filesystem containment remains host-owned. */
export function createProjectFileActions(
  client: FileClient,
  resolveWorkspace: (id: string) => Promise<WorkspaceIdentity | null>,
  signal?: AbortSignal,
): AmbleProjectFileActions {
  const active = () => {
    if (signal?.aborted) throw new Error("AMBLE_FILES_DISPOSED: Reconnect to the computer.");
  };
  const selected = async (scope: AmbleProjectFileScope) => {
    active();
    if (!scope.projectId || !scope.workspaceId)
      throw new Error("AMBLE_FILES_SCOPE_DENIED: Select an active workspace in this project.");
    const workspace = await resolveWorkspace(scope.workspaceId);
    active();
    if (
      !workspace ||
      workspace.id !== scope.workspaceId ||
      workspace.projectId !== scope.projectId ||
      workspace.archivingAt ||
      !workspace.workspaceDirectory
    ) {
      throw new Error("AMBLE_FILES_SCOPE_DENIED: Select an active workspace in this project.");
    }
    return workspace.workspaceDirectory;
  };
  const recheck = async (scope: AmbleProjectFileScope, directory: string) => {
    if ((await selected(scope)) !== directory)
      throw new Error("AMBLE_FILES_SCOPE_CHANGED: The workspace changed. Select the file again.");
  };
  return {
    async read(options) {
      const directory = await selected(options);
      const file = relativePath(options.path, false);
      const limit = bounded(options.maxBytes ?? 1024 * 1024, MAX_BYTES);
      const result = await client.readFile(directory, file, options.requestId, limit, 30_000);
      await recheck(options, directory);
      if (result.size > limit || result.bytes.byteLength > limit)
        throw new Error("AMBLE_FILES_TOO_LARGE: Select a smaller file.");
      return result;
    },
    async list(options) {
      const directory = await selected(options);
      const file = relativePath(options.path ?? ".", true);
      const limit = bounded(options.maxEntries ?? 250, 1000);
      const result = await client.listDirectory(directory, file, options.requestId);
      await recheck(options, directory);
      return {
        path: result.path,
        entries: result.entries.slice(0, limit),
        truncated: result.entries.length > limit,
      };
    },
  };
}
