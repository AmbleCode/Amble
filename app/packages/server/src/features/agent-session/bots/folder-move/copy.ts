// Copies one Bot folder to a staging folder and proves the copy, without changing the original.
// Work is resumable: a copy cut short by the startup time limit, a crash or a locked file keeps
// what it has, and the next run copies only what is missing or has changed.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readlink,
  realpath,
  rm,
  stat as statTarget,
  symlink,
  utimes,
  readFile,
} from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/** Why a folder cannot be moved. The Bot keeps working where it is. */
export type FolderBlocker =
  | "too_large"
  | "link_outside"
  | "git_worktree"
  | "python_environment"
  | "special_file"
  | "locked_or_unreadable";

export class FolderMoveStop extends Error {
  constructor(
    readonly reason: FolderBlocker | "time_limit",
    readonly detail: string,
  ) {
    super(reason);
  }
}

export interface FolderEntry {
  /** Path inside the folder, with forward slashes. */
  path: string;
  type: "directory" | "file" | "link";
  size: number;
  modifiedMs: number;
  mode: number;
  /** A relative link's text, recreated as it is. */
  link?: string;
  /** What the link leads to. Windows makes folder links and file links differently. */
  linksTo?: "directory" | "file";
}

export interface FolderScan {
  entries: FolderEntry[];
  bytes: number;
}

export const FOLDER_LIMITS = { bytes: 1024 * 1024 * 1024, entries: 50_000 } as const;

const inside = (root: string, target: string) => {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
};

/**
 * Lists a folder and refuses what a copy would break: links that point outside it or by an
 * absolute path, Git worktree pointers and Python environments (both record absolute paths).
 */
export async function scanFolder(
  root: string,
  limits: { bytes: number; entries: number } = FOLDER_LIMITS,
  checkTime: () => void = () => {},
): Promise<FolderScan> {
  const entries: FolderEntry[] = [];
  let bytes = 0;
  const canonicalRoot = await realpath(root).catch(unreadable(""));
  const walk = async (relative: string): Promise<void> => {
    const directory = path.join(root, relative);
    const names = await readdir(directory).catch(unreadable(relative));
    for (const name of names.sort()) {
      checkTime();
      const child = relative ? `${relative}/${name}` : name;
      const full = path.join(root, child);
      const stat = await lstat(full).catch(unreadable(child));
      const base = { path: child, modifiedMs: Math.floor(stat.mtimeMs), mode: stat.mode };
      if (stat.isSymbolicLink()) {
        const link = await readlink(full).catch(unreadable(child));
        if (path.isAbsolute(link) || !inside(root, path.resolve(directory, link)))
          throw new FolderMoveStop("link_outside", child);
        // Where it really leads, through every link on the way. A broken link proves nothing.
        const target = await realpath(full).catch(() => null);
        if (!target || !inside(canonicalRoot, target))
          throw new FolderMoveStop("link_outside", child);
        const reached = await statTarget(full).catch(unreadable(child));
        const linksTo = reached.isDirectory() ? "directory" : "file";
        entries.push({ ...base, type: "link", size: 0, link, linksTo });
      } else if (stat.isDirectory()) {
        if (name === "worktrees" && path.basename(directory) === ".git") {
          if ((await readdir(full).catch(unreadable(child))).length > 0)
            throw new FolderMoveStop("git_worktree", child);
        }
        entries.push({ ...base, type: "directory", size: 0 });
        await walk(child);
      } else if (stat.isFile()) {
        if (name === "pyvenv.cfg") throw new FolderMoveStop("python_environment", child);
        if (name === ".git") {
          const text = await readFile(full, "utf8").catch(unreadable(child));
          if (text.startsWith("gitdir:")) throw new FolderMoveStop("git_worktree", child);
        }
        bytes += stat.size;
        entries.push({ ...base, type: "file", size: stat.size });
      } else {
        throw new FolderMoveStop("special_file", child);
      }
      if (bytes > limits.bytes || entries.length > limits.entries)
        throw new FolderMoveStop("too_large", child);
    }
  };
  await walk("");
  return { entries, bytes };
}

function unreadable(at: string) {
  return (): never => {
    throw new FolderMoveStop("locked_or_unreadable", at || ".");
  };
}

/**
 * What has already been copied and read back: path to the source facts and content digest.
 * `confirmed` marks a file carried from an earlier start that was compared with its source again.
 */
export type CopiedFiles = Record<
  string,
  { size: number; modifiedMs: number; sha256: string; confirmed?: boolean }
>;

async function digestFile(file: string, checkTime: () => void): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) {
    checkTime();
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

async function copyFileVerified(
  source: string,
  target: string,
  entry: FolderEntry,
  checkTime: () => void,
): Promise<string> {
  const hash = createHash("sha256");
  await rm(target, { force: true });
  await pipeline(
    createReadStream(source),
    new Transform({
      transform(chunk: Buffer, _encoding, done) {
        try {
          checkTime();
          hash.update(chunk);
          done(null, chunk);
        } catch (error) {
          done(error as Error);
        }
      },
    }),
    createWriteStream(target, { flags: "wx", mode: 0o600 }),
  );
  const sha256 = hash.digest("hex");
  if ((await digestFile(target, checkTime)) !== sha256)
    throw new FolderMoveStop("locked_or_unreadable", entry.path);
  await chmod(target, entry.mode & 0o777);
  const time = new Date(entry.modifiedMs);
  await utimes(target, time, time);
  return sha256;
}

/**
 * Brings `staging` up to the scanned source. Only this staging folder is ever written or cleared.
 * `record` is called as files are verified so progress survives an interruption. Returns the files
 * copied and read back by this run; the rest were carried from an earlier one.
 */
export async function copyFolder(input: {
  source: string;
  staging: string;
  scan: FolderScan;
  copied: CopiedFiles;
  checkTime(): void;
  record?(): Promise<void>;
}): Promise<ReadonlySet<string>> {
  const { source, staging, scan, copied, checkTime } = input;
  const fresh = new Set<string>();
  await mkdir(staging, { recursive: true, mode: 0o700 });
  await removeStale(staging, scan);
  let unrecorded = 0;
  for (const entry of scan.entries) {
    checkTime();
    const from = path.join(source, entry.path);
    const to = path.join(staging, entry.path);
    if (entry.type === "directory") {
      await mkdir(to, { recursive: true, mode: 0o700 });
      continue;
    }
    if (entry.type === "link") {
      await rm(to, { force: true });
      await symlink(entry.link!, to, entry.linksTo === "directory" ? "dir" : "file");
      continue;
    }
    const done = copied[entry.path];
    if (done && done.size === entry.size && done.modifiedMs === entry.modifiedMs) {
      const present = await lstat(to).catch(() => null);
      if (present?.isFile() && present.size === entry.size) continue;
    }
    try {
      const sha256 = await copyFileVerified(from, to, entry, checkTime);
      copied[entry.path] = { size: entry.size, modifiedMs: entry.modifiedMs, sha256 };
      fresh.add(entry.path);
    } catch (error) {
      if (error instanceof FolderMoveStop) throw error;
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOSPC") throw error;
      throw new FolderMoveStop("locked_or_unreadable", entry.path);
    }
    unrecorded += 1;
    if (unrecorded >= 50) {
      unrecorded = 0;
      await input.record?.();
    }
  }
  await input.record?.();
  return fresh;
}

/**
 * Whether `copy` still holds exactly what was copied from `source`, read in full: nothing added,
 * removed or changed. Anything that cannot be proven counts as changed.
 */
export async function isUntouchedCopy(
  source: string,
  copy: string,
  copied: CopiedFiles,
): Promise<boolean> {
  const reread = Object.fromEntries(
    Object.entries(copied).map(([file, facts]) => [file, { ...facts, confirmed: false }]),
  );
  return assertCopyMatches({
    source,
    staging: copy,
    copied: reread,
    fresh: new Set(),
    checkTime: () => {},
  }).then(
    () => true,
    () => false,
  );
}

/** Removes from the staging copy what the source no longer holds or holds as another kind. */
async function removeStale(staging: string, scan: FolderScan): Promise<void> {
  const wanted = new Map(scan.entries.map((entry) => [entry.path, entry.type]));
  const walk = async (relative: string): Promise<void> => {
    for (const name of await readdir(path.join(staging, relative))) {
      const child = relative ? `${relative}/${name}` : name;
      const full = path.join(staging, child);
      const stat = await lstat(full);
      let type: FolderEntry["type"] = "file";
      if (stat.isSymbolicLink()) type = "link";
      else if (stat.isDirectory()) type = "directory";
      if (wanted.get(child) !== type) await rm(full, { recursive: true, force: true });
      else if (type === "directory") await walk(child);
    }
  };
  await walk("");
}

/**
 * The last proof before records change: the source is still what was copied, and the staging
 * folder holds exactly it. A file copied by this run was read back then. A file carried from an
 * earlier run has both copies read again, since its size and time alone do not show its contents;
 * one that differs is forgotten so the next run copies it afresh.
 */
export async function assertCopyMatches(input: {
  source: string;
  staging: string;
  copied: CopiedFiles;
  fresh: ReadonlySet<string>;
  checkTime(): void;
}): Promise<void> {
  const unlimited = { bytes: Number.MAX_SAFE_INTEGER, entries: Number.MAX_SAFE_INTEGER };
  const source = await scanFolder(input.source, unlimited, input.checkTime);
  const staging = await scanFolder(input.staging, unlimited, input.checkTime);
  const shape = (scan: FolderScan) =>
    scan.entries
      .map(
        (entry) =>
          `${entry.type} ${entry.path} ${entry.size} ${entry.link ?? ""} ${entry.linksTo ?? ""}`,
      )
      .join("\n");
  if (shape(source) !== shape(staging))
    throw new FolderMoveStop("locked_or_unreadable", "copy differs");
  for (const entry of source.entries) {
    if (entry.type !== "file") continue;
    const done = input.copied[entry.path];
    if (!done || done.size !== entry.size || done.modifiedMs !== entry.modifiedMs)
      throw new FolderMoveStop("locked_or_unreadable", entry.path);
    if (input.fresh.has(entry.path) || done.confirmed) continue;
    for (const root of [input.source, input.staging]) {
      const digest = await digestFile(path.join(root, entry.path), input.checkTime);
      if (digest !== done.sha256) {
        delete input.copied[entry.path];
        throw new FolderMoveStop("locked_or_unreadable", entry.path);
      }
    }
    done.confirmed = true;
  }
}
