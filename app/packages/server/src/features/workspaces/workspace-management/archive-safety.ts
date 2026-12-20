import { createHash } from "node:crypto";
import { lstat, open, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";

import { WORKSPACE_ARCHIVE_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

import { runWithRepositoryRoot } from "../../../utils/git-repository-discovery.js";
import { parseGitRevParsePath } from "../../../utils/git-rev-parse-path.js";
import { createRealpathAwarePathMatcher } from "../../../utils/path.js";
import { runGitCommandBytes } from "../../../utils/run-git-command.js";

/** The slice of an archive target's backing directory the safety check reads. */
export interface WorktreeArchiveBacking {
  path: string;
  isPaseoOwnedWorktree: boolean;
  mainRepoRoot: string | null;
  /** Active workspaces nested inside this one; their files are not this archive's to discard. */
  nestedWorkspacePaths?: readonly string[];
  /**
   * A worktree manager plugin owns this worktree's removal. That path has its own clean
   * check (`assertCleanWorktree` when not forced), so dirtiness is refused there with the
   * directory retained instead of turning the whole archive into a refusal.
   */
  worktreeManagerPluginId?: string | null;
}

/** The owner's confirmation to discard uncommitted changes, bound to a status fingerprint. */
export interface WorktreeArchiveConfirmation {
  /** Legacy explicit discard: keep the directory out of the check regardless of fingerprint. */
  force?: boolean;
  confirmDiscardUncommittedChanges?: true;
  uncommittedChangesFingerprint?: string;
}

export class DirtyWorktreeArchiveError extends Error {
  readonly code = WORKSPACE_ARCHIVE_DIAGNOSTIC_CODES.UNCOMMITTED_CHANGES;

  constructor(
    readonly count: number,
    readonly paths: string[],
    readonly fingerprint: string | null,
    readonly statusCheckFailed = false,
  ) {
    super(
      statusCheckFailed
        ? "Unable to inspect worktree changes. Archive was refused."
        : `This workspace has ${count} uncommitted changes. Ask the owner to archive it from the Amble app.`,
    );
    this.name = "DirtyWorktreeArchiveError";
  }
}

export async function assertWorktreeArchiveSafe(
  backing: WorktreeArchiveBacking | null,
  request: WorktreeArchiveConfirmation,
): Promise<string | null> {
  if (!backing?.isPaseoOwnedWorktree) return null;

  let output: Buffer;
  let gitDir: string;
  try {
    gitDir = await inspectOwnedWorktreeIdentity(backing);
    const result = await runGitCommandBytes(
      [
        "--git-dir",
        gitDir,
        "--work-tree",
        backing.path,
        "status",
        "--porcelain=v1",
        "--untracked-files=all",
        "-z",
      ],
      { cwd: backing.path, envOverlay: { GIT_OPTIONAL_LOCKS: "0" } },
    );
    if (result.truncated) throw new Error("Git status output was truncated");
    output = result.stdout;
    await inspectOwnedWorktreeIdentity(backing, gitDir);
  } catch {
    // An explicit force already accepted discarding whatever Git found; an unreadable
    // worktree must not turn that into a refusal.
    if (request.force === true) return null;
    throw new DirtyWorktreeArchiveError(0, [], null, true);
  }

  const entries = output.toString("utf8").split("\0");
  const excluded = (backing.nestedWorkspacePaths ?? []).map((root) => resolve(root));
  const isExcluded = (relativePath: string) => {
    if (excluded.length === 0) return false;
    const absolutePath = resolve(backing.path, relativePath);
    return excluded.some(
      (root) => absolutePath === root || absolutePath.startsWith(`${root}${sep}`),
    );
  };
  const paths: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (!entry) continue;
    const entryPath = entry.slice(3);
    const renamed = entry[0] === "R" || entry[1] === "R" || entry[0] === "C" || entry[1] === "C";
    if (renamed) index++; // porcelain -z includes the old path after a rename/copy
    if (isExcluded(entryPath)) continue;
    paths.push(entryPath);
  }
  if (paths.length === 0) return gitDir;
  // The worktree manager plugin removes through its own path, where a non-forced removal
  // already refuses a dirty worktree and keeps the directory. Refusing the archive here
  // instead would block the plugin's kept-work outcome the caller expects.
  if (backing.worktreeManagerPluginId) return gitDir;

  const fingerprint = createHash("sha256").update(output).digest("hex");
  if (
    request.force === true ||
    (request.confirmDiscardUncommittedChanges === true &&
      request.uncommittedChangesFingerprint === fingerprint)
  )
    return gitDir;
  throw new DirtyWorktreeArchiveError(paths.length, paths.slice(0, 10), fingerprint);
}

/** Cooperative cancellation and admission a long archive rechecks between effects. */
export interface ArchiveEffectDependencies {
  beforeEffect?(): Promise<void>;
  assertCurrent?(): void;
  signal?: AbortSignal;
}

/**
 * The archive's one admission checkpoint. An explicit archive passes no hooks, so its
 * behavior is unchanged; a managed caller can abort between effects.
 */
export async function assertArchiveEffect(dependencies: ArchiveEffectDependencies): Promise<void> {
  dependencies.signal?.throwIfAborted();
  await dependencies.beforeEffect?.();
  dependencies.signal?.throwIfAborted();
  dependencies.assertCurrent?.();
}

/**
 * Rechecks the worktree's current Git identity before a later effect. A changed marker
 * keeps the directory; the caller reports the recovery without untrusted Git output.
 */
export function createWorktreeIdentityGuard(
  backing: WorktreeArchiveBacking,
  validatedGitDir: string | null,
  onChanged: () => void,
): () => Promise<boolean> {
  return async () => {
    try {
      if (!validatedGitDir) throw new Error("Missing validated worktree identity");
      await inspectOwnedWorktreeIdentity(backing, validatedGitDir);
      return true;
    } catch {
      onChanged();
      return false;
    }
  };
}

const MAX_GIT_IDENTITY_BYTES = 64 * 1024;

async function readGitIdentityPath(filename: string, prefix = ""): Promise<string> {
  if (!(await lstat(filename)).isFile()) throw new Error("Invalid worktree identity file");
  const file = await open(filename, "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_GIT_IDENTITY_BYTES)
      throw new Error("Invalid worktree identity file");
    const bytes = Buffer.alloc(MAX_GIT_IDENTITY_BYTES + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > MAX_GIT_IDENTITY_BYTES)
      throw new Error("Worktree identity file exceeds its bound");
    const text = bytes.subarray(0, length).toString("utf8");
    if (!text.startsWith(prefix)) throw new Error("Invalid worktree identity file");
    const value = parseGitRevParsePath(text.slice(prefix.length));
    if (!value) throw new Error("Invalid worktree identity path");
    return resolve(dirname(filename), value);
  } finally {
    await file.close();
  }
}

// A durable owned-worktree record is not proof of the repository Git discovers.
// Require its exact root, repository and linked admin backpointer before status
// or lifecycle effects. Pin status to that admin directory; never discover a parent.
export async function inspectOwnedWorktreeIdentity(
  backing: WorktreeArchiveBacking,
  expectedGitDir?: string,
): Promise<string> {
  if (!backing.mainRepoRoot) throw new Error("Missing worktree repository identity");
  const result = await runGitCommandBytes(
    [
      "rev-parse",
      "--path-format=absolute",
      "--show-toplevel",
      "--git-common-dir",
      "--absolute-git-dir",
    ],
    {
      cwd: backing.path,
      envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
      maxOutputBytes: MAX_GIT_IDENTITY_BYTES,
    },
  );
  const values = result.stdout.toString("utf8").trim().split(/\r?\n/).map(parseGitRevParsePath);
  if (
    result.truncated ||
    values.length !== 3 ||
    values.some((value) => !value || !isAbsolute(value))
  )
    throw new Error("Invalid Git worktree identity");
  const [topLevel, commonDir, gitDir] = await Promise.all(values.map((value) => realpath(value!)));
  if (!createRealpathAwarePathMatcher(await realpath(backing.path))(topLevel!))
    throw new Error("Git selected another worktree root");
  // A bare repository root has no `.git` to discover, so it has to be named to git.
  const mainRepoRoot = backing.mainRepoRoot;
  const main = await runWithRepositoryRoot(mainRepoRoot, () =>
    runGitCommandBytes(["rev-parse", "--path-format=absolute", "--git-common-dir"], {
      cwd: mainRepoRoot,
      envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
      maxOutputBytes: MAX_GIT_IDENTITY_BYTES,
    }),
  );
  const mainCommonDir = parseGitRevParsePath(main.stdout.toString("utf8"));
  if (
    main.truncated ||
    !mainCommonDir ||
    !isAbsolute(mainCommonDir) ||
    !createRealpathAwarePathMatcher(commonDir!)(await realpath(mainCommonDir))
  )
    throw new Error("Git selected another repository");
  if (
    !createRealpathAwarePathMatcher(await realpath(join(commonDir!, "worktrees")))(dirname(gitDir!))
  )
    throw new Error("Git selected another admin directory");
  if (expectedGitDir && !createRealpathAwarePathMatcher(expectedGitDir)(gitDir!))
    throw new Error("Worktree admin identity changed");
  const marker = join(backing.path, ".git");
  const markerTarget = await readGitIdentityPath(marker, "gitdir: ");
  const backpointer = await readGitIdentityPath(join(gitDir!, "gitdir"));
  if (
    !createRealpathAwarePathMatcher(gitDir!)(await realpath(markerTarget)) ||
    !createRealpathAwarePathMatcher(await realpath(marker))(await realpath(backpointer))
  )
    throw new Error("Worktree admin backpointer mismatch");
  return gitDir!;
}
