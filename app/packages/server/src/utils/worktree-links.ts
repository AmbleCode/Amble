// Git for Windows follows NTFS junctions and deletes or overwrites the files they point to, when
// removing a worktree and in every command that writes the working tree. So every link is taken out
// of a checkout before Git, or anything else, is asked to change its files.

import { AsyncLocalStorage } from "node:async_hooks";
import type { Dirent, Stats } from "node:fs";
import {
  lstat,
  mkdir,
  readdir,
  readlink,
  realpath,
  rmdir,
  stat,
  symlink,
  unlink,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { RunGitCommand } from "./run-git-command.js";

interface WorktreeLink {
  path: string;
  target: string;
  /** A junction written as a volume name, which Node reports as a directory. */
  volumeJunction?: true;
}

/** A link is in the way and cannot be dealt with safely, so nothing may change the checkout. */
export class WorktreeLinkError extends Error {}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

/**
 * Where a reparse point that Node reports as a plain directory leads, or null when it stays put
 * (a cloud folder). A junction to `\\?\Volume{...}` or a volume mounted on a folder is such a
 * directory, and Git for Windows deletes what is behind it.
 */
export async function redirectTarget(path: string, stats: Stats): Promise<string | null> {
  const parent = dirname(path);
  const [real, realParent, parentStats] = await Promise.all([
    realpath(path),
    realpath(parent),
    lstat(parent),
  ]);
  const staysPut = real.toLowerCase() === join(realParent, basename(path)).toLowerCase();
  // A volume with no drive letter resolves to its mount folder; only the device differs.
  return staysPut && stats.dev === parentStats.dev ? null : real;
}

/** Every directory or dangling link below `root`, found without following any of them. */
async function findDirectoryLinks(root: string): Promise<WorktreeLink[]> {
  const links: WorktreeLink[] = [];
  const pending = [root];
  const visit = async (directory: string) => {
    let entries: Dirent[];
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        pending.push(path);
        continue;
      }
      if (!entry.isSymbolicLink()) continue;
      // Windows also lists other reparse points, such as cloud folders, as links.
      const stats = await lstat(path);
      if (!stats.isSymbolicLink()) {
        if (!stats.isDirectory()) continue;
        const target = await redirectTarget(path, stats);
        if (target === null) pending.push(path);
        else links.push({ path, target, volumeJunction: true });
        continue;
      }
      const targetStats = await stat(path).catch(() => null);
      if (targetStats && !targetStats.isDirectory()) continue;
      links.push({ path, target: await readlink(path) });
    }
  };
  while (pending.length > 0) {
    await Promise.all(pending.splice(-32).map(visit));
  }
  return links;
}

/**
 * Committed symlinks that Git still sees as unchanged. Git unlinks these without following them,
 * and removing them here would make a clean worktree look modified.
 */
async function readUnchangedTrackedLinks(
  worktreePath: string,
  runGit: RunGitCommand,
): Promise<Set<string>> {
  if (!(await lstat(join(worktreePath, ".git")).catch(() => null))) return new Set();
  const options = {
    cwd: worktreePath,
    envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
    maxOutputBytes: 256 * 1024 * 1024,
  };
  try {
    const index = await runGit(["ls-files", "--stage", "-z"], options);
    const tracked = new Set(
      index.stdout
        .split("\0")
        .filter((entry) => entry.startsWith("120000 "))
        .map((entry) => entry.slice(entry.indexOf("\t") + 1)),
    );
    if (tracked.size === 0) return tracked;
    const status = await runGit(
      ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=no"],
      options,
    );
    for (const entry of status.stdout.split("\0")) tracked.delete(entry.slice(3));
    return tracked;
  } catch {
    // Unknown to Git, so treat every link as one that must be unlinked.
    return new Set();
  }
}

async function findRemovableLinks(
  worktreePath: string,
  runGit: RunGitCommand,
): Promise<WorktreeLink[]> {
  const links = await findDirectoryLinks(worktreePath).catch((error: unknown) => {
    throw new WorktreeLinkError(`Could not check for links: ${(error as Error).message}`, {
      cause: error,
    });
  });
  if (links.length === 0) return links;
  const tracked = await readUnchangedTrackedLinks(worktreePath, runGit);
  return links.filter(
    (link) => !tracked.has(relative(worktreePath, link.path).split(sep).join("/")),
  );
}

/** Recreate unlinked links when the checkout survived; a removed or half-removed one has no .git. */
async function restoreLinks(
  worktreePath: string,
  links: WorktreeLink[],
  marker: string,
  cause?: unknown,
): Promise<void> {
  if (links.length === 0) return;
  if (!(await lstat(join(worktreePath, marker)).catch(() => null))) return;
  const failed: string[] = [];
  for (const { path, target } of links) {
    try {
      await mkdir(dirname(path), { recursive: true });
      await symlink(target, path, isAbsolute(target) ? "junction" : "dir");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") failed.push(`${path} -> ${target}`);
    }
  }
  if (failed.length === 0) return;
  const reason = cause instanceof Error ? `${cause.message}\n` : "";
  throw new Error(`${reason}Could not restore worktree links: ${failed.join(", ")}`, { cause });
}

const heldCheckouts = new AsyncLocalStorage<ReadonlySet<string>>();
const checkoutQueues = new Map<string, Promise<unknown>>();

/**
 * One link-sensitive operation per checkout at a time. Without this, one operation could restore
 * the links while another is still writing files.
 */
function withCheckoutLock<T>(root: string, run: () => Promise<T>): Promise<T> {
  const key = resolve(root).toLowerCase();
  const held = heldCheckouts.getStore();
  if (held?.has(key)) return run();
  const enter = () => heldCheckouts.run(new Set([...(held ?? []), key]), run);
  const next = (checkoutQueues.get(key) ?? Promise.resolve()).then(enter, enter);
  const settled = next.catch(() => undefined);
  checkoutQueues.set(key, settled);
  void settled.then(() => {
    if (checkoutQueues.get(key) === settled) checkoutQueues.delete(key);
    return undefined;
  });
  return next;
}

async function removeLink(link: WorktreeLink): Promise<boolean> {
  try {
    // `unlink` refuses these; `rmdir` removes the junction and leaves its target alone.
    await (link.volumeJunction ? rmdir(link.path) : unlink(link.path));
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw new WorktreeLinkError(
      `Could not remove the link ${link.path}; nothing else was changed: ${(error as Error).message}`,
      { cause: error },
    );
  }
}

interface LinksRemovedOptions {
  runGit: RunGitCommand;
  /** Refusals that must happen while the links are still in place. */
  beforeUnlink?: () => Promise<void>;
  /** What must still exist for links to be restored. Removal uses `.git`; other writes use ".". */
  restoreMarker?: string;
}

/**
 * Run an operation on a checkout with its directory links unlinked, never their targets.
 * `run` does not start when a link cannot be removed. Links come back if the checkout remains and
 * the operation did not put something else in their place.
 * Only Windows needs this: elsewhere Git unlinks symlinks without following them.
 */
export async function withWorktreeLinksRemoved<T>(
  worktreePath: string,
  run: () => Promise<T>,
  { runGit, beforeUnlink, restoreMarker = ".git" }: LinksRemovedOptions,
): Promise<T> {
  if (process.platform !== "win32") return run();
  return withCheckoutLock(worktreePath, async () => {
    const links = await findRemovableLinks(worktreePath, runGit);
    if (links.length === 0) return run();
    await beforeUnlink?.();

    const unlinked: WorktreeLink[] = [];
    let result: T;
    try {
      for (const link of links) {
        if (await removeLink(link)) unlinked.push(link);
      }
      result = await run();
    } catch (error) {
      // A Git process that may still be running must not get its links back.
      if ((error as NodeJS.ErrnoException)?.code !== "GIT_PROCESS_CLEANUP_UNCONFIRMED") {
        await restoreLinks(worktreePath, unlinked, restoreMarker, error);
      }
      throw error;
    }
    await restoreLinks(worktreePath, unlinked, restoreMarker);
    return result;
  });
}

interface GitInvocation {
  command: string;
  args: string[];
  workTree: string | null;
}

function parseGitInvocation(argv: readonly string[]): GitInvocation {
  let workTree: string | null = null;
  let index = 0;
  for (; index < argv.length && argv[index].startsWith("-"); index++) {
    const option = argv[index];
    if (option === "--work-tree") workTree = argv[index + 1];
    if (option.startsWith("--work-tree=")) workTree = option.slice("--work-tree=".length);
    if (["-c", "-C", "--git-dir", "--work-tree", "--namespace"].includes(option)) index++;
  }
  return { command: argv[index] ?? "", args: argv.slice(index + 1), workTree };
}

type HasFlag = (long: string, short?: string) => boolean;

const always = () => true;

/** For each command that writes files, whether these arguments make it do so. */
const WORKING_TREE_WRITERS = new Map<string, (has: HasFlag, args: string[]) => boolean>([
  ["am", always],
  ["checkout", always],
  ["checkout-index", always],
  ["cherry-pick", always],
  ["merge", always],
  ["mv", always],
  ["pull", always],
  ["rebase", always],
  ["revert", always],
  ["switch", always],
  ["apply", (has) => !has("--cached") && !has("--check")],
  ["clean", (has) => !has("--dry-run", "n")],
  ["read-tree", (has) => has("-u")],
  ["reset", (has) => has("--hard") || has("--merge") || has("--keep")],
  ["restore", (has) => !has("--staged", "S") || has("--worktree", "W")],
  ["rm", (has) => !has("--cached") && !has("--dry-run", "n")],
  ["sparse-checkout", (_has, args) => args[0] !== "list"],
  [
    "stash",
    (_has, args) => !["list", "show", "drop", "store", "create", "clear"].includes(args[0] ?? ""),
  ],
  ["submodule", (_has, args) => args.some((arg) => arg === "update" || arg === "deinit")],
]);

/** Whether a Git command can delete or overwrite working-tree files. */
export function gitCommandWritesWorkingTree(argv: readonly string[]): boolean {
  const { command, args } = parseGitInvocation(argv);
  const end = args.indexOf("--");
  const flags = (end === -1 ? args : args.slice(0, end)).filter((arg) => arg.startsWith("-"));
  const has: HasFlag = (long, short) =>
    flags.some(
      (flag) =>
        flag === long || (short !== undefined && new RegExp(`^-[a-zA-Z]*${short}`).test(flag)),
    );
  return WORKING_TREE_WRITERS.get(command)?.(has, args) ?? false;
}

async function findCheckoutRoot(cwd: string): Promise<string | null> {
  for (let directory = resolve(cwd); ; directory = dirname(directory)) {
    if (await lstat(join(directory, ".git")).catch(() => null)) return directory;
    if (dirname(directory) === directory) return null;
  }
}

/** Refuse a path that reaches through a link below `root`. The path may itself be a link. */
async function assertNotBeneathLink(root: string, path: string): Promise<void> {
  const segments = relative(root, resolve(root, path)).split(sep);
  if (segments[0] === "..") return;
  for (let length = 1; length < segments.length; length++) {
    const ancestor = join(root, ...segments.slice(0, length));
    const stats = await lstat(ancestor).catch((error: unknown) => {
      if (isMissing(error)) return null;
      throw new WorktreeLinkError(`Could not check ${path} for links`, { cause: error });
    });
    if (!stats) return;
    if (stats.isSymbolicLink()) {
      const link = segments.slice(0, length).join("/");
      throw new WorktreeLinkError(
        `${path} is inside the link ${link}, so it was not changed. Remove the link ${link} itself instead.`,
      );
    }
  }
}

/** Run one Git command so that it cannot reach through a link in the checkout. Windows only. */
export async function runGitWithoutFollowingLinks<T>(
  argv: readonly string[],
  options: { cwd: string; workTree?: string; runGit: RunGitCommand },
  run: () => Promise<T>,
): Promise<T> {
  const invocation = parseGitInvocation(argv);
  const workTree = invocation.workTree ?? options.workTree;
  const root = workTree ? resolve(options.cwd, workTree) : await findCheckoutRoot(options.cwd);
  if (!root) return run();
  // A move takes a directory's links with it, so they stay in place and reaching through one is
  // refused instead.
  if (invocation.command === "mv") {
    for (const path of invocation.args.filter((arg) => !arg.startsWith("-"))) {
      await assertNotBeneathLink(root, resolve(options.cwd, path));
    }
    return run();
  }
  return withWorktreeLinksRemoved(root, run, { runGit: options.runGit, restoreMarker: "." });
}

/**
 * Prepare a discard of `paths`, relative to the checkout root. A path reaching through a link is
 * refused. A link that is itself discarded, or sits in a discarded directory, is removed without
 * touching its target. Ignored links that hold no tracked files are not changes and stay.
 */
export async function discardLinks(
  root: string,
  paths: readonly string[],
  runGit: RunGitCommand,
): Promise<void> {
  if (process.platform !== "win32") return;
  await withCheckoutLock(root, async () => {
    for (const path of paths) await assertNotBeneathLink(root, path);
    const selected = paths.map((path) => resolve(root, path).toLowerCase());
    const links = (await findRemovableLinks(root, runGit)).filter(({ path }) => {
      const link = path.toLowerCase();
      return selected.some((entry) => link === entry || link.startsWith(join(entry, sep)));
    });
    for (const link of links) {
      const name = relative(root, link.path).split(sep).join("/");
      const options = { cwd: root };
      const ignored = await runGit(["check-ignore", "-q", "--", name], {
        ...options,
        acceptExitCodes: [0, 1],
      });
      if (ignored.exitCode === 0) {
        const tracked = await runGit(
          ["--literal-pathspecs", "ls-files", "-z", "--", name],
          options,
        );
        if (!tracked.stdout) continue;
      }
      await removeLink(link);
    }
  });
}
