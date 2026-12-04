// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Command } from "commander";
import { createInterface } from "node:readline/promises";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { connectToDaemon, getDaemonHost } from "../../utils/client.js";
import type { CommandError, OutputSchema, SingleResult } from "../../output/index.js";

interface WorkspaceArchiveResult {
  workspaceId: string;
  status: "archived";
  archivedAt: string;
  removedDirectory?: boolean;
  directoryLeftBehind?: { path: string; reason: string };
}

const workspaceArchiveSchema: OutputSchema<WorkspaceArchiveResult> = {
  idField: "workspaceId",
  columns: [
    { header: "WORKSPACE ID", field: "workspaceId", width: 20 },
    { header: "STATUS", field: "status", width: 10 },
    { header: "ARCHIVED AT", field: "archivedAt", width: 26 },
    { header: "RETAINED PATH", field: (item) => item.directoryLeftBehind?.path },
    { header: "REASON", field: (item) => item.directoryLeftBehind?.reason },
  ],
};

export async function runArchiveCommand(
  workspaceId: string,
  options: {
    host?: string;
    force?: boolean;
    daemonTarget: import("../../utils/daemon-target.js").DaemonTarget;
  },
  _command: Command,
): Promise<SingleResult<WorkspaceArchiveResult>> {
  return runArchiveCommandWithDeps(workspaceId, options);
}

export interface ArchiveCommandDeps {
  connect?: typeof connectToDaemon;
  interactive?: boolean;
  write?: (line: string) => void;
  ask?: (prompt: string) => Promise<string>;
}

async function askForWorkspaceName(prompt: string): Promise<string> {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await reader.question(prompt);
  } finally {
    reader.close();
  }
}

async function findWorkspaceName(
  client: Pick<DaemonClient, "fetchWorkspaces">,
  workspaceId: string,
) {
  let cursor: string | undefined;
  do {
    const payload = await client.fetchWorkspaces({
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    const workspace = payload.entries.find((entry) => entry.id === workspaceId);
    if (workspace) return workspace.name;
    cursor = payload.pageInfo.nextCursor ?? undefined;
  } while (cursor);
  throw new Error("Workspace name is unavailable; archive remains canceled.");
}

async function retryConfirmedArchive(
  client: DaemonClient,
  workspaceId: string,
  deps: ArchiveCommandDeps,
): Promise<Awaited<ReturnType<DaemonClient["archiveWorkspace"]>>> {
  const payload = await client.archiveWorkspace(workspaceId);
  const refusal = payload.archiveRefusal;
  if (!refusal) return payload;
  if (
    refusal.statusCheckFailed ||
    !refusal.fingerprint ||
    !(deps.interactive ?? (process.stdin.isTTY && process.stdout.isTTY))
  ) {
    throw new Error(payload.error ?? "Worktree archive was refused");
  }
  const write = deps.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  write(`This workspace has ${refusal.count} uncommitted changes:`);
  for (const path of refusal.paths) write(`  ${JSON.stringify(path)}`);
  const remaining = refusal.count - refusal.paths.length;
  if (remaining > 0) write(`  and ${remaining} more`);
  const workspaceName = await findWorkspaceName(client, workspaceId);
  const answer = await (deps.ask ?? askForWorkspaceName)(
    "Delete these uncommitted changes and archive? Type the workspace name to confirm: ",
  );
  if (answer !== workspaceName) {
    throw new Error("Archive canceled; workspace and files remain unchanged.");
  }
  return client.archiveWorkspace(workspaceId, undefined, {
    confirmDiscardUncommittedChanges: true,
    uncommittedChangesFingerprint: refusal.fingerprint,
  });
}

export async function runArchiveCommandWithDeps(
  workspaceId: string,
  options: {
    host?: string;
    force?: boolean;
    daemonTarget: import("../../utils/daemon-target.js").DaemonTarget;
  },
  deps: ArchiveCommandDeps = {},
): Promise<SingleResult<WorkspaceArchiveResult>> {
  const host = getDaemonHost({ target: options.daemonTarget });
  const client = await (deps.connect ?? connectToDaemon)({ target: options.daemonTarget }).catch(
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw {
        code: "DAEMON_NOT_RUNNING",
        message: `Cannot connect to daemon at ${host}: ${message}`,
      } satisfies CommandError;
    },
  );
  try {
    const payload = options.force
      ? await client.archiveWorkspace(workspaceId, undefined, { force: true })
      : await retryConfirmedArchive(client, workspaceId, deps);
    if (payload.error) {
      throw new Error(payload.error);
    }
    if (!payload.archivedAt) {
      throw new Error("Workspace archive did not return an archive timestamp");
    }
    return {
      type: "single",
      data: {
        workspaceId,
        status: "archived",
        archivedAt: payload.archivedAt,
        removedDirectory: payload.removedDirectory,
        directoryLeftBehind: payload.directoryLeftBehind,
      },
      schema: workspaceArchiveSchema,
    };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw { code: "WORKSPACE_ARCHIVE_FAILED", message } satisfies CommandError;
  } finally {
    await client.close().catch(() => undefined);
  }
}
