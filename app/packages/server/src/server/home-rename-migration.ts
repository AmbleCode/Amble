// Moves the default daemon home to ~/.amble: copy, verify, then switch with one rename.
//
// COMPAT(previousHome): the previous home is read and never modified or deleted here, apart
// from its daemon lock, which is held for the duration so that no older daemon can start
// while its files are being copied.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readdir,
  readlink,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DEFAULT_HOME_DIRECTORY, isDaemonHome, PREVIOUS_HOME_DIRECTORY } from "./amble-home.js";
import { HOME_MIGRATION_RECORD, isKeptInPlace } from "./home-folder.js";
import { acquirePidLock, PidLockError, releasePidLock } from "./pid-lock.js";
import { ensurePrivateDirectory } from "./private-files.js";

export const HOME_MIGRATION_VERSION = 1;
/** A copy in progress. It is ours alone: safe to resume, and safe to discard. */
export const HOME_MIGRATION_STAGING = `${DEFAULT_HOME_DIRECTORY}.migrating`;

export type HomeRenameResult =
  /** An explicit home was chosen, or there is nothing under the previous name. */
  | { outcome: "not-needed" }
  /** Both folders exist. The one holding daemon data is in use; nothing is merged. */
  | { outcome: "both-present" }
  /** Saved records point into the previous home by full path, so it stays in use. */
  | { outcome: "kept"; folders: string[] }
  /** An older daemon is still running on the previous home. */
  | { outcome: "deferred-running" }
  /** Nothing was switched; the previous home is still in use and the next start retries. */
  | { outcome: "failed"; reason: string }
  | {
      outcome: "migrated";
      files: number;
      bytes: number;
      keptInPlace: string[];
    };

export interface HomeRenameOptions {
  env?: NodeJS.ProcessEnv;
  userHome?: string;
  log?: (message: string) => void;
  /** Test seam: runs after each file is staged. Throwing stands in for a crash or a full disk. */
  onFileStaged?: (relativePath: string) => void | Promise<void>;
}

// The daemon's own process state and logs, at the top of the home. A file by such a name deeper
// down belongs to a person or a Bot.
const NOT_COPIED =
  /^([^\\/]+\.(pid|sock)|(daemon|supervisor|terminal-worker)[^\\/]*\.log|daemon\.exit)$/;

// Chats, Bots and queued messages save the full path of files in these folders. A copy would
// leave those records pointing at the previous home while new work went to the copy.
const RECORDED_BY_PATH = [
  "Bots",
  "bot/Chords",
  "uploads",
  "paseo-attachments",
  "desktop-attachments",
  "plans",
  "workspaces",
];

export async function migrateDefaultHome(
  options: HomeRenameOptions = {},
): Promise<HomeRenameResult> {
  const env = options.env ?? process.env;
  const log = options.log ?? ((message: string) => process.stderr.write(`${message}\n`));
  if ((env.AMBLE_HOME ?? env.LYRE_HOME ?? env.PASEO_HOME) !== undefined) {
    return { outcome: "not-needed" };
  }
  const userHome = options.userHome ?? os.homedir();
  const source = path.join(userHome, PREVIOUS_HOME_DIRECTORY);
  const target = path.join(userHome, DEFAULT_HOME_DIRECTORY);
  const sourceStats = await lstat(source).catch(() => null);
  if (!sourceStats) return { outcome: "not-needed" };
  if (await exists(target)) {
    if (!(await exists(path.join(target, HOME_MIGRATION_RECORD)))) {
      reportBothPresent(log, source, target);
      return { outcome: "both-present" };
    }
    return { outcome: "not-needed" };
  }
  // A home that is itself a link was arranged by its owner. Leave it alone.
  if (!sourceStats.isDirectory()) return { outcome: "not-needed" };

  const recorded = await foldersRecordedByPath(source);
  if (recorded.length) {
    log(
      `Amble home: staying in ${source}. Saved records point into ${recorded.join(
        ", ",
      )} by full path.`,
    );
    return { outcome: "kept", folders: recorded };
  }

  try {
    await acquirePidLock(source, null, { ownerPid: process.pid });
  } catch (error) {
    if (error instanceof PidLockError && error.existingLock) {
      log("Amble home: an earlier daemon is still running, so its data stays where it is for now.");
      return { outcome: "deferred-running" };
    }
    return failed(log, error);
  }

  const staging = path.join(userHome, HOME_MIGRATION_STAGING);
  try {
    // Another starter may have finished between the first check and the lock.
    if (await exists(target)) return { outcome: "not-needed" };
    await removeUnlessDirectory(staging);
    ensurePrivateDirectory(staging);
    const staged = await stageHome(source, staging, options.onFileStaged);
    await verifyStagedFiles(source, staging, staged.files);
    await writeFile(
      path.join(staging, HOME_MIGRATION_RECORD),
      `${JSON.stringify(
        {
          version: HOME_MIGRATION_VERSION,
          from: source,
          completedAt: new Date().toISOString(),
          files: staged.files.length,
          bytes: staged.bytes,
          keptInPlace: staged.keptInPlace,
        },
        null,
        2,
      )}\n`,
      { mode: 0o600 },
    );
    // The switch. Until this rename every reader still resolves the previous home.
    await rename(staging, target);
    const keptInPlace = Object.keys(staged.keptInPlace).sort();
    log(
      `Amble home: copied ${staged.files.length} files (${staged.bytes} bytes) to ${target}. ` +
        `${source} was not changed. Left in place: ${keptInPlace.join(", ") || "nothing"}.`,
    );
    return {
      outcome: "migrated",
      files: staged.files.length,
      bytes: staged.bytes,
      keptInPlace,
    };
  } catch (error) {
    // Roll back: discard the copy. A killed process leaves it behind for the next start.
    // rm does not follow links, so nothing outside the staging folder is touched.
    await rm(staging, { recursive: true, force: true }).catch(() => {});
    return failed(log, error);
  } finally {
    await releasePidLock(source, { ownerPid: process.pid });
  }
}

/** Names the home in use; see `resolveDefaultHome`. */
function reportBothPresent(log: (message: string) => void, source: string, target: string): void {
  const [used, other] =
    isDaemonHome(target) || !isDaemonHome(source) ? [target, source] : [source, target];
  log(`Amble home: using ${used}. ${other} also exists and was left untouched.`);
}

async function foldersRecordedByPath(home: string): Promise<string[]> {
  const recorded: string[] = [];
  for (const folder of RECORDED_BY_PATH) {
    if (await holdsFiles(path.join(home, folder))) recorded.push(folder);
  }
  return recorded;
}

/** Whether there is any file or link at or below `folder`. */
async function holdsFiles(folder: string): Promise<boolean> {
  const stats = await lstat(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  });
  if (!stats) return false;
  if (!stats.isDirectory()) return true;
  for (const name of await readdir(folder)) {
    if (await holdsFiles(path.join(folder, name))) return true;
  }
  return false;
}

/**
 * Clears a link or file where a staged folder belongs. Writing through a link would change, and
 * later prune, whatever it points at.
 */
async function removeUnlessDirectory(target: string): Promise<void> {
  const stats = await lstat(target).catch(() => null);
  if (stats && !stats.isDirectory()) await rm(target, { force: true });
}

async function exists(file: string): Promise<boolean> {
  return (await lstat(file).catch(() => null)) !== null;
}

function failed(log: (message: string) => void, error: unknown): HomeRenameResult {
  // Only the error code: messages can quote file contents.
  const reason = (error as NodeJS.ErrnoException)?.code ?? "UNKNOWN";
  log(
    `Amble home: could not move to the new folder (${reason}). Nothing was changed; retrying next start.`,
  );
  return { outcome: "failed", reason };
}

interface StagedHome {
  files: string[];
  bytes: number;
  keptInPlace: Record<string, string>;
}

export async function stageHome(
  source: string,
  staging: string,
  onFileStaged: HomeRenameOptions["onFileStaged"],
  /**
   * Set when `source` is one folder from inside a home, not a home. Everything in it is copied,
   * and `relocate` says where each link's destination is after the move.
   */
  folder?: { relocate: (destination: string) => string },
): Promise<StagedHome> {
  const result: StagedHome = { files: [], bytes: 0, keptInPlace: {} };
  const visit = async (relative: string): Promise<void> => {
    const from = path.join(source, relative);
    const to = path.join(staging, relative);
    const entries = await readdir(from, { withFileTypes: true });
    const wanted = new Set<string>();
    for (const entry of entries) {
      const child = path.join(relative, entry.name);
      if (!folder && !relative && entry.isDirectory() && isKeptInPlace(entry.name)) {
        result.keptInPlace[entry.name] = path.join(source, entry.name);
        continue;
      }
      if (!folder && NOT_COPIED.test(child)) continue;
      if (entry.isDirectory()) {
        wanted.add(entry.name);
        await removeUnlessDirectory(path.join(staging, child));
        await mkdir(path.join(staging, child), { recursive: true });
        await copyMode(path.join(source, child), path.join(staging, child));
        await visit(child);
      } else if (entry.isSymbolicLink()) {
        wanted.add(entry.name);
        await copyLink(path.join(source, child), path.join(staging, child), folder?.relocate);
      } else if (entry.isFile()) {
        wanted.add(entry.name);
        result.bytes += await stageFile(path.join(source, child), path.join(staging, child));
        result.files.push(child);
        await onFileStaged?.(child);
      }
    }
    // Drop anything an interrupted earlier attempt staged that the source no longer has.
    for (const name of await readdir(to)) {
      if (!wanted.has(name)) await rm(path.join(to, name), { recursive: true, force: true });
    }
  };
  await visit("");
  return result;
}

/** Copies one file unless an interrupted attempt already did. Returns its size. */
async function stageFile(from: string, to: string): Promise<number> {
  const { size } = await lstat(from);
  const existing = await lstat(to).catch(() => null);
  if (existing?.isFile() && existing.size === size && (await sameContent(from, to))) return size;
  if (existing) await rm(to, { recursive: true, force: true });
  await copyFile(from, to);
  await copyMode(from, to);
  return size;
}

async function copyMode(from: string, to: string): Promise<void> {
  // Windows takes its access list from the private staging folder instead.
  if (process.platform === "win32") return;
  await chmod(to, (await lstat(from)).mode & 0o777);
}

async function copyLink(
  from: string,
  to: string,
  relocate: (destination: string) => string = (destination) => destination,
): Promise<void> {
  const destination = await readlink(from);
  await rm(to, { recursive: true, force: true });
  const resolved = path.resolve(path.dirname(from), destination);
  // A link whose target is gone is made a junction too: a file link needs rights people often lack.
  const type =
    process.platform === "win32" && !(await lstat(resolved).catch(() => null))?.isFile()
      ? "junction"
      : "file";
  // A junction is always absolute, and Node would resolve a relative one against the staging
  // folder, so resolve it against where it is now.
  await symlink(relocate(type === "junction" ? resolved : destination), to, type);
}

export async function verifyStagedFiles(
  source: string,
  staging: string,
  files: string[],
): Promise<void> {
  for (const file of files) {
    if (!(await sameContent(path.join(source, file), path.join(staging, file)))) {
      throw Object.assign(new Error("Staged copy differs from its source"), {
        code: "VERIFY_MISMATCH",
      });
    }
  }
}

async function sameContent(left: string, right: string): Promise<boolean> {
  return (await digest(left)) === (await digest(right));
}

async function digest(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}
