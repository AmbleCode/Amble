import { lstat, readdir } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";

import {
  DirtyWorktreeArchiveError,
  assertWorktreeArchiveSafe,
} from "../../features/workspaces/workspace-management/archive-safety.js";
import { createRealpathAwarePathMatcher, isRealpathInsideRoot } from "../../utils/path.js";
import { getWorktreeLastUsedAt } from "./last-used.js";

/** The slice of an active workspace record the listing reads. */
export interface ManagedWorktreeWorkspaceRef {
  workspaceId: string;
  cwd: string;
  worktreeRoot?: string | null;
  mainRepoRoot?: string | null;
  title?: string | null;
  displayName?: string | null;
}

/** The slice of an agent the listing reads. */
export interface ManagedWorktreeAgentRef {
  id: string;
  cwd: string;
  workspaceId?: string | null;
  lifecycle: string;
  title?: string | null;
}

export interface ManagedWorktreeCandidate {
  path: string;
  branchName?: string | null;
}

export interface ListManagedWorktreesDependencies {
  listWorkspaces: () => Promise<readonly ManagedWorktreeWorkspaceRef[]>;
  /** Amble-owned worktrees of one repository (listPaseoWorktrees). */
  listWorktreesForRepo: (repoRoot: string) => Promise<readonly ManagedWorktreeCandidate[]>;
  listAgents: () => readonly ManagedWorktreeAgentRef[];
  /** Working directories that have a terminal open. */
  listTerminalCwds: () => readonly string[];
  /** Commits not on the remote; null when unknown (no remote, unreadable). */
  getAheadOfOrigin: (worktreePath: string) => Promise<number | null>;
  /** Defaults to the shared archive-safety check; overridable for tests. */
  checkUncommitted?: (worktreePath: string, mainRepoRoot: string) => Promise<string | null>;
  /** Defaults to getWorktreeLastUsedAt. */
  getLastUsedAt?: (worktreePath: string) => Promise<number | string | null>;
  /** Defaults to measureDirectorySize with the default budget. */
  measureSize?: (worktreePath: string) => Promise<number | null>;
  /** Overall time allowed for all size measurements. */
  totalSizeBudgetMs?: number;
  now?: () => number;
}

export const SIZE_WALK_MAX_ENTRIES = 50_000;
export const SIZE_WALK_MAX_MS = 1_500;
const DEFAULT_TOTAL_SIZE_BUDGET_MS = 8_000;

export interface MeasureDirectorySizeOptions {
  maxEntries?: number;
  maxMs?: number;
  now?: () => number;
}

/**
 * Total size of the files under a directory, in bytes. Never follows a symbolic link or a
 * junction (both are skipped, not counted) and gives up with null once the entry or time
 * budget is spent, because the answer is only informational.
 */
export async function measureDirectorySize(
  root: string,
  options: MeasureDirectorySizeOptions = {},
): Promise<number | null> {
  const maxEntries = options.maxEntries ?? SIZE_WALK_MAX_ENTRIES;
  const maxMs = options.maxMs ?? SIZE_WALK_MAX_MS;
  const now = options.now ?? Date.now;
  const deadline = now() + maxMs;
  let entries = 0;
  let total = 0;
  const pending: string[] = [root];
  while (pending.length > 0) {
    const dir = pending.pop() as string;
    let children;
    try {
      children = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children) {
      entries += 1;
      if (entries > maxEntries || now() > deadline) return null;
      // A link or junction may lead outside the worktree; neither it nor its target is counted.
      if (child.isSymbolicLink()) continue;
      const full = join(dir, child.name);
      if (child.isDirectory()) {
        // Windows reports some junctions as plain directories to readdir; lstat tells them apart.
        try {
          const info = await lstat(full);
          if (info.isSymbolicLink() || !info.isDirectory()) continue;
        } catch {
          continue;
        }
        pending.push(full);
      } else if (child.isFile()) {
        try {
          total += (await lstat(full)).size;
        } catch {
          // Removed while walking.
        }
      }
    }
  }
  return total;
}

async function defaultCheckUncommitted(
  worktreePath: string,
  mainRepoRoot: string,
): Promise<string | null> {
  try {
    await assertWorktreeArchiveSafe(
      { path: worktreePath, isPaseoOwnedWorktree: true, mainRepoRoot },
      {},
    );
    return null;
  } catch (error) {
    if (error instanceof DirtyWorktreeArchiveError) {
      if (error.statusCheckFailed) return "Its changes could not be checked";
      return error.count === 1
        ? "It has an uncommitted change"
        : `It has ${error.count} uncommitted changes`;
    }
    return "Its changes could not be checked";
  }
}

function toIso(value: number | string | null): string | null {
  if (value === null) return null;
  if (typeof value === "string") return value;
  return Number.isFinite(value) ? new Date(value).toISOString() : null;
}

function isInside(root: string, candidate: string): boolean {
  return (
    createRealpathAwarePathMatcher(root)(candidate) || isRealpathInsideRoot(root, candidate)
  );
}

function repoNameOf(mainRepoRoot: string): string {
  return basename(resolve(mainRepoRoot)) || mainRepoRoot;
}

/** Amble-owned worktrees across the registered projects, with owner, safety and size. */
export async function listManagedWorktrees(
  deps: ListManagedWorktreesDependencies,
): Promise<ManagedWorktreeEntry[]> {
  const now = deps.now ?? Date.now;
  const workspaces = await deps.listWorkspaces();

  // One repository per main checkout, however many workspaces point at it.
  const repoRoots = new Map<string, string>();
  for (const workspace of workspaces) {
    const root = workspace.mainRepoRoot ?? workspace.worktreeRoot ?? workspace.cwd;
    const key = resolve(root);
    if (!repoRoots.has(key)) repoRoots.set(key, root);
  }

  const agents = deps.listAgents().filter((agent) => agent.lifecycle !== "closed");
  const terminalCwds = deps.listTerminalCwds();
  const checkUncommitted = deps.checkUncommitted ?? defaultCheckUncommitted;
  const getLastUsedAt = deps.getLastUsedAt ?? getWorktreeLastUsedAt;
  const measure = deps.measureSize ?? ((path: string) => measureDirectorySize(path));
  const sizeDeadline = now() + (deps.totalSizeBudgetMs ?? DEFAULT_TOTAL_SIZE_BUDGET_MS);

  const seen = new Set<string>();
  const result: ManagedWorktreeEntry[] = [];

  for (const [repoKey, repoRoot] of repoRoots) {
    let candidates: readonly ManagedWorktreeCandidate[];
    try {
      candidates = await deps.listWorktreesForRepo(repoRoot);
    } catch {
      continue;
    }
    for (const candidate of candidates) {
      const path = resolve(candidate.path);
      // The main checkout is never a managed worktree.
      if (path === repoKey || seen.has(path)) continue;
      seen.add(path);

      const matchesWorktree = createRealpathAwarePathMatcher(path);
      const ownerWorkspace =
        workspaces.find(
          (workspace) =>
            matchesWorktree(workspace.worktreeRoot ?? workspace.cwd) ||
            matchesWorktree(workspace.cwd),
        ) ?? null;
      const here = agents.filter(
        (agent) =>
          isInside(path, agent.cwd) ||
          (ownerWorkspace !== null && agent.workspaceId === ownerWorkspace.workspaceId),
      );
      const running = here.find((agent) => agent.lifecycle === "running") ?? null;
      const owner = running ?? here[0] ?? null;
      const ownedByLiveChat = here.length > 0;
      const terminalOpen = terminalCwds.some((cwd) => isInside(path, cwd));

      let notRemovableReason: string | null = null;
      if (running) notRemovableReason = "A chat is running in it";
      else if (terminalOpen) notRemovableReason = "A terminal is open in it";
      else if (ownedByLiveChat) notRemovableReason = "A chat still uses it";
      if (!notRemovableReason) {
        notRemovableReason = await checkUncommitted(path, repoRoot);
      }
      if (!notRemovableReason) {
        const ahead = await deps.getAheadOfOrigin(path).catch(() => null);
        if (ahead !== null && ahead > 0) {
          notRemovableReason =
            ahead === 1 ? "It has a commit that is not pushed" : `It has ${ahead} commits that are not pushed`;
        }
      }

      let sizeBytes: number | null = null;
      if (now() < sizeDeadline) {
        sizeBytes = await measure(path).catch(() => null);
      }

      result.push({
        path,
        repoName: repoNameOf(repoRoot),
        branch: candidate.branchName ?? null,
        ownerAgentId: owner?.id ?? null,
        ownerWorkspaceId: ownerWorkspace?.workspaceId ?? owner?.workspaceId ?? null,
        ownerTitle:
          owner?.title ?? ownerWorkspace?.title ?? ownerWorkspace?.displayName ?? null,
        ownedByLiveChat,
        lastUsedAt: toIso(await getLastUsedAt(path).catch(() => null)),
        sizeBytes,
        removable: notRemovableReason === null,
        notRemovableReason,
      });
    }
  }

  return result;
}
