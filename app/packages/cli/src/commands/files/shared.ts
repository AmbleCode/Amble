import { resolve } from "node:path";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DaemonTarget } from "../../utils/daemon-target.js";
import { connectToDaemon, getDaemonHost } from "../../utils/client.js";
import type { CommandError, CommandOptions } from "../../output/index.js";

export interface FilesCommandOptions extends CommandOptions {
  host?: string;
  cwd?: string;
  workspace?: string;
}

export const FILES_SEARCH_LIMIT = 100;
export const FILES_FIND_DEFAULT_LIMIT = 50;

/** Connect to the selected daemon, mapping transport failures to a stable code. */
export async function connectFilesClient(target: DaemonTarget): Promise<DaemonClient> {
  const daemonHost = getDaemonHost({ target });
  try {
    return await connectToDaemon({ target });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && "message" in error) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw {
      code: "DAEMON_NOT_RUNNING",
      message: `Cannot connect to daemon at ${daemonHost}: ${message}`,
      details: "Start the daemon with: amble-foundation daemon start",
    } satisfies CommandError;
  }
}

/**
 * A bounded, positive result limit. The daemon caps suggestions at 100, so an
 * unbounded CLI value would silently truncate; reject it instead.
 */
export function parseFilesLimit(raw: unknown, fallback = FILES_FIND_DEFAULT_LIMIT): number {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const value = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isInteger(value) || value < 1 || value > FILES_SEARCH_LIMIT) {
    throw {
      code: "INVALID_OPTIONS",
      message: `--limit must be an integer between 1 and ${FILES_SEARCH_LIMIT}`,
    } satisfies CommandError;
  }
  return value;
}

export function defaultFilesCwd(cwd: string | undefined, fallback: string): string {
  return resolve(cwd ?? fallback);
}

/**
 * Directory of the workspace a command was pointed at. The daemon resolves
 * relative paths on its own machine, so the CLI sends the stored absolute
 * workspace directory rather than the caller's shell path.
 */
export function selectWorkspaceDirectory(
  workspaces: ReadonlyArray<{ id: string; workspaceDirectory: string }>,
  workspaceId: string,
): string {
  const match = workspaces.find((workspace) => workspace.id === workspaceId);
  if (!match) {
    throw {
      code: "WORKSPACE_NOT_FOUND",
      message: `No workspace found with id ${workspaceId}`,
      details: "Run amble-foundation workspace ls to list workspaces.",
    } satisfies CommandError;
  }
  return match.workspaceDirectory;
}

export async function resolveFilesCwd(
  client: DaemonClient,
  options: FilesCommandOptions,
): Promise<string> {
  if (!options.workspace) return defaultFilesCwd(options.cwd, process.cwd());
  const payload = await client.fetchWorkspaces({ page: { limit: 200 } });
  return selectWorkspaceDirectory(payload.entries, options.workspace);
}

export function toFilesCommandError(code: string, action: string, error: unknown): CommandError {
  if (error && typeof error === "object" && "code" in error && "message" in error) {
    return error as CommandError;
  }
  const message = error instanceof Error ? error.message : String(error);
  return { code, message: `Failed to ${action}: ${message}` };
}

/**
 * Content search arrived with `features.filesSearch`. Gate once on the host's
 * advertised capability, then run or tell the user to update the host.
 */
export function assertFilesSearchSupported(features: { filesSearch?: boolean } | undefined): void {
  // COMPAT(filesSearch): added in v0.8.1, remove gate after 2027-03-16.
  if (features?.filesSearch !== true) {
    throw {
      code: "DAEMON_UPDATE_REQUIRED",
      message: "Update the host to search file contents.",
    } satisfies CommandError;
  }
}
