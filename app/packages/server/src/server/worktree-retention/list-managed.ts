import { lstat, readdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";
import pLimit from "p-limit";

import {
  DirtyWorktreeArchiveError,
  assertWorktreeArchiveSafe,
} from "../../features/workspaces/workspace-management/archive-safety.js";
import { resolveGitDirsFromAncestors } from "../../git-metadata/index.js";
import { areEquivalentPaths, getRelativePathInsideRoot } from "../../utils/path.js";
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
  /** Describe only this worktree, for the check right before a removal. */
  onlyPath?: string;
  /** The shared Git directory of a checkout; null when there is none. */
  findCommonGitDir?: (repoRoot: string) => Promise<string | null>;
  now?: () => number;
}

export const SIZE_WALK_MAX_ENTRIES = 50_000;
export const SIZE_WALK_MAX_MS = 1_500;
const DEFAULT_TOTAL_SIZE_BUDGET_MS = 8_000;
const REPO_CONCURRENCY = 6;
const DESCRIBE_CONCURRENCY = 4;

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

function repoNameOf(mainRepoRoot: string): string {
  return basename(resolve(mainRepoRoot)) || mainRepoRoot;
}

/** A path as written and as resolved on disk. Resolved once per listing, off the event loop. */
type PathVariants = (path: string) => Promise<readonly string[]>;

function createPathVariants(): PathVariants {
  const known = new Map<string, Promise<readonly string[]>>();
  return (path) => {
    let variants = known.get(path);
    if (!variants) {
      variants = realpath(path).then(
        (real) => (real === path ? [path] : [path, real]),
        () => [path],
      );
      known.set(path, variants);
    }
    return variants;
  };
}

function anyPair(
  left: readonly string[],
  right: readonly string[],
  matches: (a: string, b: string) => boolean,
): boolean {
  return left.some((a) => right.some((b) => matches(a, b)));
}

const isInside = (root: readonly string[], candidate: readonly string[]) =>
  anyPair(root, candidate, (a, b) => getRelativePathInsideRoot(a, b) !== null);

async function defaultFindCommonGitDir(repoRoot: string): Promise<string | null> {
  return (await resolveGitDirsFromAncestors(repoRoot))?.commonDir ?? null;
}

/**
 * One entry per repository, however many workspaces (or their own worktrees) point at it. The
 * value is the main checkout when Git's layout names it.
 */
async function repositoriesOf(
  workspaces: readonly ManagedWorktreeWorkspaceRef[],
  findCommonGitDir: (repoRoot: string) => Promise<string | null>,
): Promise<{ root: string; isGit: boolean }[]> {
  const roots = new Set(workspaces.map((w) => resolve(w.mainRepoRoot ?? w.worktreeRoot ?? w.cwd)));
  const limit = pLimit(REPO_CONCURRENCY);
  const found = await Promise.all(
    [...roots].map((root) =>
      limit(async () => {
        const commonDir = await findCommonGitDir(root).catch(() => null);
        if (commonDir === null) return { key: root, root, isGit: false };
        const main = basename(commonDir) === ".git" ? dirname(commonDir) : root;
        return { key: resolve(commonDir), root: main, isGit: true };
      }),
    ),
  );
  return [...new Map(found.map((repo) => [repo.key, repo])).values()];
}

interface ListingContext {
  deps: ListManagedWorktreesDependencies;
  workspaces: readonly ManagedWorktreeWorkspaceRef[];
  agents: readonly ManagedWorktreeAgentRef[];
  terminalCwds: readonly string[];
  variantsOf: PathVariants;
  now: () => number;
  /** Starts with the first size walk, so slow Git checks do not use up the size budget. */
  sizeDeadline: () => number;
}

/** Why the worktree must stay; null when it may be removed. */
async function findKeepReason(
  { deps, terminalCwds, variantsOf }: ListingContext,
  path: string,
  repoRoot: string,
  here: readonly ManagedWorktreeAgentRef[],
): Promise<string | null> {
  if (here.some((agent) => agent.lifecycle === "running")) return "A chat is running in it";
  const variants = await variantsOf(path);
  for (const cwd of terminalCwds) {
    if (isInside(variants, await variantsOf(cwd))) return "A terminal is open in it";
  }
  if (here.length > 0) return "A chat still uses it";
  const uncommitted = await (deps.checkUncommitted ?? defaultCheckUncommitted)(path, repoRoot);
  return uncommitted ?? (await (deps.checkUnsaved ?? findWorktreeRemovalBlocker)(path));
}

async function findOwnerWorkspace(
  { workspaces, variantsOf }: ListingContext,
  path: readonly string[],
): Promise<ManagedWorktreeWorkspaceRef | undefined> {
  for (const workspace of workspaces) {
    const roots = await variantsOf(workspace.worktreeRoot ?? workspace.cwd);
    const cwds = await variantsOf(workspace.cwd);
    if (anyPair(path, [...roots, ...cwds], areEquivalentPaths)) return workspace;
  }
  return undefined;
}

async function findAgentsHere(
  { agents, variantsOf }: ListingContext,
  path: readonly string[],
  ownerWorkspace: ManagedWorktreeWorkspaceRef | undefined,
): Promise<ManagedWorktreeAgentRef[]> {
  const here: ManagedWorktreeAgentRef[] = [];
  for (const agent of agents) {
    if (
      (ownerWorkspace !== undefined && agent.workspaceId === ownerWorkspace.workspaceId) ||
      isInside(path, await variantsOf(agent.cwd))
    )
      here.push(agent);
  }
  return here;
}

async function describeWorktree(
  context: ListingContext,
  candidate: ManagedWorktreeCandidate,
  path: string,
  repoRoot: string,
): Promise<ManagedWorktreeEntry> {
  const { deps, variantsOf, now, sizeDeadline } = context;
  const variants = await variantsOf(path);
  const ownerWorkspace = await findOwnerWorkspace(context, variants);
  const here = await findAgentsHere(context, variants, ownerWorkspace);
  const owner = here.find((agent) => agent.lifecycle === "running") ?? here[0];
  const notRemovableReason = await findKeepReason(context, path, repoRoot, here);
  const measure = deps.measureSize ?? ((target: string) => measureDirectorySize(target));
  const sizeBytes = now() < sizeDeadline() ? await measure(path).catch(() => null) : null;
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
  let sizeDeadline: number | undefined;
  const context: ListingContext = {
    deps,
    workspaces,
    agents: (await deps.listAgents()).filter((agent) => agent.lifecycle !== "closed"),
    terminalCwds: deps.listTerminalCwds(),
    variantsOf: createPathVariants(),
    now,
    sizeDeadline: () =>
      (sizeDeadline ??= now() + (deps.totalSizeBudgetMs ?? DEFAULT_TOTAL_SIZE_BUDGET_MS)),
  };

  const repositories = await repositoriesOf(
    workspaces,
    deps.findCommonGitDir ?? defaultFindCommonGitDir,
  );
  const repoLimit = pLimit(REPO_CONCURRENCY);
  let failure: unknown;
  const listed = await Promise.all(
    repositories.map(({ root, isGit }) =>
      repoLimit(async () => {
        try {
          return { root, candidates: await deps.listWorktreesForRepo(root) };
        } catch (error) {
          // A folder that is not a repository has no worktrees; a repository that fails does.
          if (isGit) failure = error;
          return { root, candidates: [] };
        }
      }),
    ),
  );

  const wanted = deps.onlyPath === undefined ? undefined : resolve(deps.onlyPath);
  const seen = new Map<string, { candidate: ManagedWorktreeCandidate; root: string }>();
  for (const { root, candidates } of listed) {
    for (const candidate of candidates) {
      const path = resolve(candidate.path);
      // The main checkout is never a managed worktree.
      if (path === resolve(root) || seen.has(path)) continue;
      if (wanted !== undefined && !areEquivalentPaths(path, wanted)) continue;
      seen.set(path, { candidate, root });
    }
  }
  // An empty list must mean there are none, not that Git could not say.
  if (seen.size === 0 && failure !== undefined) throw failure;

  const describeLimit = pLimit(DESCRIBE_CONCURRENCY);
  return Promise.all(
    [...seen].map(([path, { candidate, root }]) =>
      describeLimit(() => describeWorktree(context, candidate, path, root)),
    ),
  );
}
