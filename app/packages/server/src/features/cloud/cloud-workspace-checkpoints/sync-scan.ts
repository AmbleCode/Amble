import type { Dirent } from "node:fs";
import { lstat, opendir, realpath } from "node:fs/promises";
import path from "node:path";
import { createRunGitCommand } from "../../../utils/run-git-command.js";
import { CHECKPOINT_LIMITS, CloudCheckpointError, checkpointPath } from "./validation.js";

export type SyncNotSyncedReason =
  | "excluded"
  | "secret"
  | "oversized"
  | "blocked"
  | "symlink"
  | "unsupported_name"
  | "case_collision"
  | "over_limit";

export interface SyncScanEntry {
  readonly path: string;
  readonly bytes: number;
}

export interface SyncScanResult {
  readonly files: readonly SyncScanEntry[];
  readonly notSynced: readonly { readonly path: string; readonly reason: SyncNotSyncedReason }[];
  /** True when the eligible set exceeded a file/byte/walk cap; the rest is listed as over_limit. */
  readonly overLimit: boolean;
  /** "git" honors .gitignore through Git itself; "walk" applies only Amble's exclusions. */
  readonly source: "git" | "walk";
}

/**
 * Per-file cap for automatic sync. The broker and manifest validation accept at most
 * CHECKPOINT_LIMITS.fileBytes, so a configured value is clamped to it. Raising it needs the
 * control-service bundle format to change first (see the contract note).
 */
export const SYNC_LIMITS = Object.freeze({
  fileBytes: CHECKPOINT_LIMITS.fileBytes,
  files: CHECKPOINT_LIMITS.files,
  totalBytes: CHECKPOINT_LIMITS.totalBytes,
  /** Walk/listing bound before the project is reported over limit without reading further. */
  candidates: 50_000,
});

// Additive to checkpointPath's credential/build/dependency exclusions. These can never be
// re-included by .gitignore negation because they are checked after Git's listing.
const syncExcludedSegments = new Set([
  ".gnupg",
  ".docker",
  ".kube",
  ".gradle",
  ".turbo",
  ".dev",
  "__pycache__",
  "pods",
  "deriveddata",
]);
const syncJunk = /^(?:\.ds_store|thumbs\.db|desktop\.ini|~\$.*|.*\.(?:swp|swo|tmp))$/iu;
const syncSecret =
  /^(?:\.git-credentials|credentials.*\.json|service-account.*\.json|secrets\..*)$|\.(?:ppk|tfstate|tfvars)$/iu;
const checkpointSecret =
  /(?:secret|credential|password|private[-_.]?key)|^(?:id_(?:rsa|dsa|ecdsa|ed25519)|\.env)|\.(?:pem|key|p12|pfx|jks|keystore)$/iu;

/** Classifies one relative path against Amble's mandatory exclusions; null means eligible. */
export function syncPathExclusion(relativePath: string): SyncNotSyncedReason | null {
  const segments = relativePath.split("/");
  if (segments.some((segment) => syncSecret.test(segment))) return "secret";
  if (
    segments.some(
      (segment) => syncExcludedSegments.has(segment.toLowerCase()) || syncJunk.test(segment),
    )
  )
    return "excluded";
  try {
    checkpointPath(relativePath);
    return null;
  } catch (error) {
    if (!(error instanceof CloudCheckpointError)) return "unsupported_name";
    if (error.code === "CLOUD_CHECKPOINT_INVALID") return "unsupported_name";
    return segments.some((segment) => checkpointSecret.test(segment)) ? "secret" : "excluded";
  }
}

export interface SyncScanOptions {
  /** Approved project workspace root from the registry; never a request-supplied path. */
  root: string;
  maxFileBytes?: number;
  maxFiles?: number;
  maxTotalBytes?: number;
  maxCandidates?: number;
  /** Test seam; production lists through Git when the root is inside a work tree. */
  listGitFiles?(root: string): Promise<readonly string[] | null>;
}

/** Discovers the eligible working tree, including untracked and uncommitted files. */
export async function scanProjectFiles(options: SyncScanOptions): Promise<SyncScanResult> {
  const maxFileBytes = Math.min(
    options.maxFileBytes ?? SYNC_LIMITS.fileBytes,
    SYNC_LIMITS.fileBytes,
  );
  const maxFiles = Math.min(options.maxFiles ?? SYNC_LIMITS.files, SYNC_LIMITS.files);
  const maxTotalBytes = Math.min(
    options.maxTotalBytes ?? SYNC_LIMITS.totalBytes,
    SYNC_LIMITS.totalBytes,
  );
  const maxCandidates = options.maxCandidates ?? SYNC_LIMITS.candidates;
  const root = await realpath(options.root);
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory()) throw new CloudCheckpointError("CLOUD_CHECKPOINT_DENIED");

  const listed = await (options.listGitFiles ?? listGitFiles)(root);
  const source = listed ? "git" : "walk";
  const notSynced: { path: string; reason: SyncNotSyncedReason }[] = [];
  let overLimit = false;
  const candidates = listed
    ? [...new Set(listed)]
    : await walk(root, maxCandidates, notSynced, () => {
        overLimit = true;
      });
  if (candidates.length > maxCandidates) {
    overLimit = true;
    candidates.length = maxCandidates;
  }
  candidates.sort();

  const safeDirectories = new Map<string, boolean>();
  const isSafeDirectory = async (relativeDirectory: string): Promise<boolean> => {
    if (!relativeDirectory) return true;
    const cached = safeDirectories.get(relativeDirectory);
    if (cached !== undefined) return cached;
    const parent = relativeDirectory.split("/").slice(0, -1).join("/");
    let safe = await isSafeDirectory(parent);
    if (safe) {
      try {
        const stat = await lstat(path.join(root, ...relativeDirectory.split("/")));
        safe = stat.isDirectory() && !stat.isSymbolicLink();
      } catch {
        safe = false;
      }
    }
    safeDirectories.set(relativeDirectory, safe);
    return safe;
  };

  const files: SyncScanEntry[] = [];
  const keys = new Map<string, string>();
  let totalBytes = 0;
  for (const relativePath of candidates) {
    const exclusion = syncPathExclusion(relativePath);
    if (exclusion) {
      notSynced.push({ path: relativePath, reason: exclusion });
      continue;
    }
    const segments = relativePath.split("/");
    const checked = (await isSafeDirectory(segments.slice(0, -1).join("/")))
      ? await inspectFile(root, segments, maxFileBytes)
      : ("symlink" as const);
    if (checked === null) continue; // Deleted after listing, or not a regular file.
    if (typeof checked === "string") {
      notSynced.push({ path: relativePath, reason: checked });
      continue;
    }
    const stat = checked;
    // Windows and default macOS volumes fold case; two names would collide on the cloud copy too.
    const key = relativePath.normalize("NFC").toLowerCase();
    const prior = keys.get(key);
    if (prior !== undefined) {
      notSynced.push({ path: relativePath, reason: "case_collision" });
      continue;
    }
    if (files.length >= maxFiles || totalBytes + stat.size > maxTotalBytes) {
      overLimit = true;
      notSynced.push({ path: relativePath, reason: "over_limit" });
      continue;
    }
    keys.set(key, relativePath);
    totalBytes += stat.size;
    files.push({ path: relativePath, bytes: stat.size });
  }
  return Object.freeze({
    files: Object.freeze(files),
    notSynced: Object.freeze(notSynced),
    overLimit,
    source,
  });
}

/** lstat without following links; a reason string means not synced, null means skip. */
async function inspectFile(
  root: string,
  segments: readonly string[],
  maxFileBytes: number,
): Promise<{ size: number } | SyncNotSyncedReason | null> {
  const absolute = path.join(root, ...segments);
  let stat;
  try {
    stat = await lstat(absolute);
  } catch {
    return null; // Deleted after listing; the next scan records it as absent.
  }
  if (stat.isSymbolicLink()) return "symlink";
  if (!stat.isFile()) return null; // Submodule gitlinks, sockets and devices are not files.
  if (stat.nlink > 1 || !contained(root, await realpathOrNull(absolute))) return "blocked";
  if (stat.size > maxFileBytes) return "oversized";
  return { size: stat.size };
}

function contained(root: string, candidate: string | null): boolean {
  if (candidate === null) return false;
  const fold = (value: string) => (process.platform === "win32" ? value.toLowerCase() : value);
  const prefix = fold(root.endsWith(path.sep) ? root : root + path.sep);
  return fold(candidate).startsWith(prefix);
}

async function realpathOrNull(target: string): Promise<string | null> {
  try {
    return await realpath(target);
  } catch {
    return null;
  }
}

const git = createRunGitCommand("cloud-project-sync-scan");

/** Git's own ignore evaluation; includes untracked files and omits ignored ones. */
async function listGitFiles(root: string): Promise<readonly string[] | null> {
  const run = (args: string[], acceptExitCodes = [0]) =>
    git(["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", ...args], {
      cwd: root,
      timeout: 20_000,
      maxOutputBytes: 16 * 1024 * 1024,
      acceptExitCodes,
      envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
    });
  try {
    const inside = await run(["rev-parse", "--is-inside-work-tree"], [0, 128]);
    if (inside.exitCode !== 0 || inside.stdout.trim() !== "true") return null;
    const listed = await run(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
    if (listed.truncated || listed.exitCode !== 0) return null;
    return listed.stdout.split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

/** Non-Git projects: walk without following links, pruning excluded directories early. */
async function walk(
  root: string,
  maxCandidates: number,
  notSynced: { path: string; reason: SyncNotSyncedReason }[],
  onLimit: () => void,
): Promise<string[]> {
  const found: string[] = [];
  const pending: string[] = [""];
  while (pending.length) {
    const relativeDirectory = pending.pop()!;
    let directory;
    try {
      directory = await opendir(path.join(root, ...relativeDirectory.split("/").filter(Boolean)));
    } catch {
      continue;
    }
    for await (const entry of directory as AsyncIterable<Dirent>) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        notSynced.push({ path: relativePath, reason: "symlink" });
        continue;
      }
      if (entry.isDirectory()) {
        // An excluded directory is pruned without enumerating it.
        if (syncPathExclusion(relativePath) === null) pending.push(relativePath);
        continue;
      }
      if (!entry.isFile()) continue;
      if (found.length >= maxCandidates) {
        onLimit(); // Leaving the loop closes the directory handle.
        return found;
      }
      found.push(relativePath);
    }
  }
  return found;
}
