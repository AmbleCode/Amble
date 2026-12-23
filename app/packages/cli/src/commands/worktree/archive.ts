// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "path";
import type { Command } from "commander";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { connectToDaemon, getDaemonHost } from "../../utils/client.js";
import {
  askForWorkspaceName,
  formatArchiveBlockedMessage,
  isBlockedOnlyByUncommittedChanges,
} from "../workspace/archive.js";
import { resolveRepositoryDirectory } from "./repository-directory.js";
import type {
  CommandOptions,
  SingleResult,
  OutputSchema,
  CommandError,
} from "../../output/index.js";

/** Result type for worktree archive command */
export interface WorktreeArchiveResult {
  name: string;
  status: "archived";
  removedAgents: string[];
  removedDirectory?: boolean;
  directoryLeftBehind?: { path: string; reason: string };
}

/** Schema for archive command output */
export const archiveSchema: OutputSchema<WorktreeArchiveResult> = {
  idField: "name",
  columns: [
    { header: "NAME", field: "name" },
    { header: "STATUS", field: "status" },
    { header: "RETAINED PATH", field: (item) => item.directoryLeftBehind?.path },
    { header: "REASON", field: (item) => item.directoryLeftBehind?.reason },
    {
      header: "REMOVED AGENTS",
      field: (item) => (item.removedAgents.length > 0 ? item.removedAgents.join(", ") : "-"),
    },
  ],
};

export interface WorktreeArchiveOptions extends CommandOptions {
  host?: string;
  cwd?: string;
  force?: boolean;
}

export type WorktreeArchiveCommandResult = SingleResult<WorktreeArchiveResult>;

export async function runArchiveCommand(
  nameArg: string,
  options: WorktreeArchiveOptions,
  _command: Command,
): Promise<WorktreeArchiveCommandResult> {
  return runArchiveCommandWithDeps(nameArg, options, { connectToDaemon });
}

async function connectOrExplain(
  connect: typeof connectToDaemon,
  options: WorktreeArchiveOptions,
  host: ReturnType<typeof getDaemonHost>,
): Promise<DaemonClient> {
  try {
    return await connect({ target: options.daemonTarget });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err) throw err;
    const message = err instanceof Error ? err.message : String(err);
    const error: CommandError = {
      code: "DAEMON_NOT_RUNNING",
      message: `Cannot connect to daemon at ${host}: ${message}`,
      details: "Start the daemon with: amble daemon start",
    };
    throw error;
  }
}

function assertArchived(
  response: Awaited<ReturnType<DaemonClient["archivePaseoWorktree"]>>,
  worktreePath: string,
): void {
  if (response.warnings && response.warnings.length > 0) {
    const error: CommandError = {
      code: "WORKTREE_ARCHIVE_BLOCKED",
      message: formatArchiveBlockedMessage(response.warnings),
      details: {
        worktreePath,
        warnings: response.warnings,
      },
    };
    throw error;
  }

  if (response.error) {
    const error: CommandError = {
      code: "WORKTREE_ARCHIVE_FAILED",
      message: `Failed to archive worktree: ${response.error.message}`,
    };
    throw error;
  }
}

export async function runArchiveCommandWithDeps(
  nameArg: string,
  options: WorktreeArchiveOptions,
  deps: {
    connectToDaemon: typeof connectToDaemon;
    interactive?: boolean;
    write?: (line: string) => void;
    ask?: (prompt: string) => Promise<string>;
  },
): Promise<WorktreeArchiveCommandResult> {
  const host = getDaemonHost({ target: options.daemonTarget });
  const cwd = resolveRepositoryDirectory(options);

  // Validate arguments
  if (!nameArg || nameArg.trim().length === 0) {
    const error: CommandError = {
      code: "MISSING_WORKTREE_NAME",
      message: "Worktree name is required",
      details: "Usage: amble worktree archive <name>",
    };
    throw error;
  }

  let client = await connectOrExplain(deps.connectToDaemon, options, host);

  try {
    const worktreePath = await resolveWorktreePath(client, cwd, nameArg);
    let response = await client.archivePaseoWorktree({
      worktreePath,
      scope: "worktree",
      ...(options.force ? { force: true } : {}),
    });

    if (
      !options.force &&
      (deps.interactive ?? (process.stdin.isTTY && process.stdout.isTTY)) &&
      isBlockedOnlyByUncommittedChanges(response.warnings)
    ) {
      // Ask again as a client the daemon refuses with a fingerprint the owner can confirm.
      await client.close().catch(() => {});
      client = await deps.connectToDaemon({
        target: options.daemonTarget,
        archiveWarnings: false,
      });
      response = await client.archivePaseoWorktree({ worktreePath, scope: "worktree" });
    }
    // An explicit --force discards uncommitted changes; otherwise Amble asks the person to
    // type the workspace name before the host's refusal fingerprint is confirmed.
    if (!options.force) {
      response = await confirmRefusedWorktreeArchive(client, worktreePath, response, deps);
    }

    assertArchived(response, worktreePath);

    const worktreeName = basename(worktreePath) || nameArg;

    return {
      type: "single",
      data: {
        name: worktreeName,
        status: "archived",
        removedAgents: response.removedAgents ?? [],
        removedDirectory: response.removedDirectory,
        directoryLeftBehind: response.directoryLeftBehind,
      },
      schema: archiveSchema,
    };
  } catch (err) {
    // Re-throw CommandError as-is
    if (err && typeof err === "object" && "code" in err) {
      throw err;
    }

    const message = err instanceof Error ? err.message : String(err);
    const error: CommandError = {
      code: "WORKTREE_ARCHIVE_FAILED",
      message: `Failed to archive worktree: ${message}`,
    };
    throw error;
  } finally {
    await client.close().catch(() => {});
  }
}

async function confirmRefusedWorktreeArchive(
  client: DaemonClient,
  worktreePath: string,
  response: Awaited<ReturnType<DaemonClient["archivePaseoWorktree"]>>,
  deps: {
    interactive?: boolean;
    write?: (line: string) => void;
    ask?: (prompt: string) => Promise<string>;
  },
): Promise<Awaited<ReturnType<DaemonClient["archivePaseoWorktree"]>>> {
  const refusal = response.archiveRefusal;
  if (!refusal) return response;
  if (
    refusal.statusCheckFailed ||
    !refusal.fingerprint ||
    !(deps.interactive ?? (process.stdin.isTTY && process.stdout.isTTY))
  ) {
    throw new Error(response.error?.message ?? "Worktree archive was refused");
  }
  const write = deps.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  write(`This workspace has ${refusal.count} uncommitted changes:`);
  for (const changedPath of refusal.paths) write(`  ${JSON.stringify(changedPath)}`);
  const remaining = refusal.count - refusal.paths.length;
  if (remaining > 0) write(`  and ${remaining} more`);
  const workspaceName = await findWorktreeWorkspaceName(client, worktreePath);
  const answer = await (deps.ask ?? askForWorkspaceName)(
    "Delete these uncommitted changes and archive? Type the workspace name to confirm: ",
  );
  if (answer !== workspaceName)
    throw new Error("Archive canceled; workspace and files remain unchanged.");
  return client.archivePaseoWorktree({
    worktreePath,
    scope: "worktree",
    confirmDiscardUncommittedChanges: true,
    uncommittedChangesFingerprint: refusal.fingerprint,
  });
}

async function findWorktreeWorkspaceName(
  client: DaemonClient,
  worktreePath: string,
): Promise<string> {
  let cursor: string | undefined;
  do {
    const payload = await client.fetchWorkspaces({
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    const workspace = payload.entries.find(
      (entry) =>
        entry.workspaceKind === "worktree" &&
        path.resolve(entry.workspaceDirectory) === path.resolve(worktreePath),
    );
    if (workspace) return workspace.name;
    cursor = payload.pageInfo.nextCursor ?? undefined;
  } while (cursor);
  throw new Error("Workspace name is unavailable; archive remains canceled.");
}

async function resolveWorktreePath(
  client: DaemonClient,
  cwd: string,
  name: string,
): Promise<string> {
  if (path.posix.isAbsolute(name) || path.win32.isAbsolute(name)) return name;

  const listResponse = await client.getPaseoWorktreeList({ cwd });

  if (listResponse.error) {
    const error: CommandError = {
      code: "WORKTREE_LIST_FAILED",
      message: `Failed to list worktrees: ${listResponse.error.message}`,
    };
    throw error;
  }

  const worktree = listResponse.worktrees.find(
    (entry) => basename(entry.worktreePath) === name || entry.branchName === name,
  );

  if (!worktree) {
    const error: CommandError = {
      code: "WORKTREE_NOT_FOUND",
      message: `Worktree not found: ${name}`,
      details: 'Use "amble worktree ls" to list available worktrees',
    };
    throw error;
  }
  return worktree.worktreePath;
}

function basename(worktreePath: string): string {
  return path.posix.isAbsolute(worktreePath)
    ? path.posix.basename(worktreePath)
    : path.win32.basename(worktreePath);
}
