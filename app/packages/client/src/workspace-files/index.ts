import type {
  DaemonClient,
  FileExplorerDirectoryPayload,
  FileReadResult,
} from "../daemon-client.js";

export type PaseoProjectFile = FileReadResult;
export type PaseoProjectFileEntry = FileExplorerDirectoryPayload["entries"][number];

export interface PaseoProjectFileScope {
  projectId: string;
  workspaceId: string;
}

export interface PaseoProjectFileReadOptions extends PaseoProjectFileScope {
  path: string;
  /** Defaults to 1 MiB; at most 16 MiB. Oversized files are refused, never truncated. */
  maxBytes?: number;
  requestId?: string;
}

export interface PaseoProjectFileListOptions extends PaseoProjectFileScope {
  path?: string;
  /** Limits returned entries; the existing host gateway owns directory enumeration. */
  maxEntries?: number;
  requestId?: string;
}

export interface PaseoProjectFileActions {
  read(options: PaseoProjectFileReadOptions): Promise<PaseoProjectFile>;
  list(options: PaseoProjectFileListOptions): Promise<{
    path: string;
    entries: PaseoProjectFileEntry[];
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
    throw new Error("LYRE_FILES_PATH_INVALID: Select a relative path inside the workspace.");
  }
  return normalized;
}

function bounded(value: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum)
    throw new Error("LYRE_FILES_LIMIT_INVALID: Choose a supported positive size limit.");
  return value;
}

/** Reuses the authenticated Explorer RPCs; filesystem containment remains host-owned. */
export function createProjectFileActions(
  client: FileClient,
  resolveWorkspace: (id: string) => Promise<WorkspaceIdentity | null>,
  signal?: AbortSignal,
): PaseoProjectFileActions {
  const active = () => {
    if (signal?.aborted) throw new Error("LYRE_FILES_DISPOSED: Reconnect to the computer.");
  };
  const selected = async (scope: PaseoProjectFileScope) => {
    active();
    if (!scope.projectId || !scope.workspaceId)
      throw new Error("LYRE_FILES_SCOPE_DENIED: Select an active workspace in this project.");
    const workspace = await resolveWorkspace(scope.workspaceId);
    active();
    if (
      !workspace ||
      workspace.id !== scope.workspaceId ||
      workspace.projectId !== scope.projectId ||
      workspace.archivingAt ||
      !workspace.workspaceDirectory
    ) {
      throw new Error("LYRE_FILES_SCOPE_DENIED: Select an active workspace in this project.");
    }
    return workspace.workspaceDirectory;
  };
  const recheck = async (scope: PaseoProjectFileScope, directory: string) => {
    if ((await selected(scope)) !== directory)
      throw new Error("LYRE_FILES_SCOPE_CHANGED: The workspace changed. Select the file again.");
  };
  return {
    async read(options) {
      const directory = await selected(options);
      const file = relativePath(options.path, false);
      const limit = bounded(options.maxBytes ?? 1024 * 1024, MAX_BYTES);
      const result = await client.readFile(directory, file, options.requestId, limit, 30_000);
      await recheck(options, directory);
      if (result.size > limit || result.bytes.byteLength > limit)
        throw new Error("LYRE_FILES_TOO_LARGE: Select a smaller file.");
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
