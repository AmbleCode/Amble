import { lstat, readdir } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";

import {
  DirtyWorktreeArchiveError,
  assertWorktreeArchiveSafe,
} from "../../features/workspaces/workspace-management/archive-safety.js";
import { createRealpathAwarePathMatcher, isRealpathInsideRoot } from "../../utils/path.js";
import { getWorktreeLastUsedAt } from "./last-used.js";
import { findWorktreeRemovalBlocker } from "./removal-blockers.js";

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
  /** Loaded and saved chats that are not archived. */
  listAgents: () =>
    | readonly ManagedWorktreeAgentRef[]
    | Promise<readonly ManagedWorktreeAgentRef[]>;
  /** Working directories that have a terminal open. */
  listTerminalCwds: () => readonly string[];
  /** Unpushed commits or ignored local files. Defaults to findWorktreeRemovalBlocker. */
  checkUnsaved?: (worktreePath: string) => Promise<string | null>;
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

/** Windows reports some junctions as plain directories to readdir; lstat tells them apart. */
async function isRealDirectory(path: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    return !info.isSymbolicLink() && info.isDirectory();
  } catch {
    return false;
  }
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
        if (await isRealDirectory(full)) pending.push(full);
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
  return createRealpathAwarePathMatcher(root)(candidate) || isRealpathInsideRoot(root, candidate);
}

function repoNameOf(mainRepoRoot: string): string {
  return basename(resolve(mainRepoRoot)) || mainRepoRoot;
}

/** One repository per main checkout, however many workspaces point at it. */
function repositoriesOf(workspaces: readonly ManagedWorktreeWorkspaceRef[]): Map<string, string> {
  const roots = new Map<string, string>();
  for (const workspace of workspaces) {
    const root = workspace.mainRepoRoot ?? workspace.worktreeRoot ?? workspace.cwd;
    const key = resolve(root);
    if (!roots.has(key)) roots.set(key, root);
  }
  return roots;
}

interface ListingContext {
  deps: ListManagedWorktreesDependencies;
  workspaces: readonly ManagedWorktreeWorkspaceRef[];
  agents: readonly ManagedWorktreeAgentRef[];
  terminalCwds: readonly string[];
  now: () => number;
  sizeDeadline: number;
}

/** Why the worktree must stay; null when it may be removed. */
async function findKeepReason(
  { deps, terminalCwds }: ListingContext,
  path: string,
  repoRoot: string,
  here: readonly ManagedWorktreeAgentRef[],
): Promise<string | null> {
  if (here.some((agent) => agent.lifecycle === "running")) return "A chat is running in it";
  if (terminalCwds.some((cwd) => isInside(path, cwd))) return "A terminal is open in it";
  if (here.length > 0) return "A chat still uses it";
  const uncommitted = await (deps.checkUncommitted ?? defaultCheckUncommitted)(path, repoRoot);
  return uncommitted ?? (await (deps.checkUnsaved ?? findWorktreeRemovalBlocker)(path));
}

async function describeWorktree(
  context: ListingContext,
  candidate: ManagedWorktreeCandidate,
  path: string,
  repoRoot: string,
): Promise<ManagedWorktreeEntry> {
  const { deps, workspaces, agents, now, sizeDeadline } = context;
  const matchesWorktree = createRealpathAwarePathMatcher(path);
  const ownerWorkspace = workspaces.find(
    (workspace) =>
      matchesWorktree(workspace.worktreeRoot ?? workspace.cwd) || matchesWorktree(workspace.cwd),
  );
  const here = agents.filter(
    (agent) =>
      isInside(path, agent.cwd) ||
      (ownerWorkspace !== undefined && agent.workspaceId === ownerWorkspace.workspaceId),
  );
  const owner = here.find((agent) => agent.lifecycle === "running") ?? here[0];
  const notRemovableReason = await findKeepReason(context, path, repoRoot, here);
  const measure = deps.measureSize ?? ((target: string) => measureDirectorySize(target));
  const sizeBytes = now() < sizeDeadline ? await measure(path).catch(() => null) : null;
  const getLastUsedAt = deps.getLastUsedAt ?? getWorktreeLastUsedAt;

  return {
    path,
    repoName: repoNameOf(repoRoot),
    branch: candidate.branchName ?? null,
    ownerAgentId: owner?.id ?? null,
    ownerWorkspaceId: ownerWorkspace?.workspaceId ?? owner?.workspaceId ?? null,
    ownerTitle: owner?.title ?? ownerWorkspace?.title ?? ownerWorkspace?.displayName ?? null,
    ownedByLiveChat: here.length > 0,
    lastUsedAt: toIso(await getLastUsedAt(path).catch(() => null)),
    sizeBytes,
    removable: notRemovableReason === null,
    notRemovableReason,
  };
}

/** Amble-owned worktrees across the registered projects, with owner, safety and size. */
export async function listManagedWorktrees(
  deps: ListManagedWorktreesDependencies,
): Promise<ManagedWorktreeEntry[]> {
  const now = deps.now ?? Date.now;
  const workspaces = await deps.listWorkspaces();
  const context: ListingContext = {
    deps,
    workspaces,
    agents: (await deps.listAgents()).filter((agent) => agent.lifecycle !== "closed"),
    terminalCwds: deps.listTerminalCwds(),
    now,
    sizeDeadline: now() + (deps.totalSizeBudgetMs ?? DEFAULT_TOTAL_SIZE_BUDGET_MS),
  };

  const seen = new Set<string>();
  const result: ManagedWorktreeEntry[] = [];
  for (const [repoKey, repoRoot] of repositoriesOf(workspaces)) {
    const candidates = await deps.listWorktreesForRepo(repoRoot).catch(() => []);
    for (const candidate of candidates) {
      const path = resolve(candidate.path);
      // The main checkout is never a managed worktree.
      if (path === repoKey || seen.has(path)) continue;
      seen.add(path);
      result.push(await describeWorktree(context, candidate, path, repoRoot));
    }
  }
  return result;
}
