// What counts as a scratch file, and the only code here that deletes one. Tracking scratch
// files an agent makes and removing them later is adapted from Hermes Agent's disk-cleanup
// plugin (NousResearch/hermes-agent at f62d4c15, plugins/disk-cleanup), MIT License,
// Copyright (c) 2025 Nous Research. Rewritten in TypeScript with narrower rules.
// See legal/licenses/hermes-agent-ab7e19a-MIT.txt.
import { createHash } from "node:crypto";
// One lstat, only for scratch-named paths, and it must happen before the agent's write does.
// oxlint-disable-next-line paseo/no-sync-io
import { lstatSync, type BigIntStats } from "node:fs";
import { lstat, readFile, realpath, unlink } from "node:fs/promises";
import path from "node:path";
import { execCommand } from "../../../utils/spawn.js";

/** A file one agent created, as it was right after the agent wrote it. */
export interface ScratchFile {
  /** Real path of the chat's folder. Nothing outside it is ever deleted. */
  root: string;
  /** Real path of the file. */
  file: string;
  dev: string;
  ino: string;
  size: number;
  sha256: string;
}

export const MAX_SCRATCH_BYTES = 5 * 1024 * 1024;

/**
 * The name has to say it is throwaway. `test_login.py` or `foo.test.ts` is usually work the person
 * asked for, so a test file counts only when it is also marked tmp or scratch.
 */
export function isScratchName(name: string): boolean {
  return (
    /^(?:test[_.-])?(?:tmp|temp|scratch)[_.-].*\.[a-z0-9]+$/iu.test(name) ||
    /.\.(?:tmp|temp|scratch)(?:\.[a-z0-9]+)?$/iu.test(name)
  );
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
}

/** True only when nothing at all is at `file`: not a file, not a folder, not a broken link. */
export function isAbsent(file: string): boolean {
  try {
    lstatSync(file);
    return false;
  } catch (error) {
    return isMissing(error);
  }
}

/** The relative parts from `root` to `file`, or null when `file` is not strictly inside. */
function partsInside(root: string, file: string): string[] | null {
  const relative = path.relative(root, file);
  if (!relative || path.isAbsolute(relative)) return null;
  const parts = relative.split(path.sep);
  return parts.includes("..") ? null : parts;
}

/**
 * True when every folder from `root` down to the file is a plain folder: no symlink, no Windows
 * junction, no `.git`, and no nested repository or worktree (which has its own `.git`).
 */
async function plainPath(root: string, file: string): Promise<boolean> {
  const parts = partsInside(root, file);
  if (!parts || parts.some((part) => part.toLowerCase() === ".git")) return false;
  // Also catches a link or junction above `root`.
  if ((await realpath(root)) !== root) return false;
  let folder = root;
  for (const part of parts.slice(0, -1)) {
    folder = path.join(folder, part);
    const stats = await lstat(folder);
    if (stats.isSymbolicLink() || !stats.isDirectory()) return false;
    try {
      await lstat(path.join(folder, ".git"));
      return false;
    } catch (error) {
      if (!isMissing(error)) return false;
    }
  }
  return (await realpath(path.dirname(file))) === path.dirname(file);
}

function plainFile(stats: BigIntStats): boolean {
  // More than one link means the same data is also some other file.
  return (
    stats.isFile() &&
    !stats.isSymbolicLink() &&
    stats.nlink === 1n &&
    stats.size <= BigInt(MAX_SCRATCH_BYTES)
  );
}

const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

/** Describes a file that may be tracked, or null when it may not. */
export async function describeScratchFile(
  cwd: string,
  target: string,
  expectedContent?: string,
): Promise<ScratchFile | null> {
  try {
    if (!isScratchName(path.basename(target))) return null;
    if ((await lstat(target)).isSymbolicLink()) return null;
    // The chat's folder is often itself reached through a link (/tmp on macOS), so both ends
    // are resolved first. A link between them is refused by comparing against the lexical path.
    const root = await realpath(cwd);
    const lexical =
      partsInside(path.resolve(cwd), path.resolve(target)) ?? partsInside(root, target);
    if (!lexical) return null;
    const file = path.join(root, ...lexical);
    if ((await realpath(file)) !== file || !(await plainPath(root, file))) return null;
    const stats = await lstat(file, { bigint: true });
    if (!plainFile(stats)) return null;
    const data = await readFile(file);
    const sha256 = digest(data);
    if (expectedContent !== undefined && digest(expectedContent) !== sha256) return null;
    return {
      root,
      file,
      dev: String(stats.dev),
      ino: String(stats.ino),
      size: data.length,
      sha256,
    };
  } catch {
    return null;
  }
}

/** Whether git says the file is untracked. Any doubt, including git not running, is a no. */
export async function gitLeavesItAlone(file: string): Promise<boolean> {
  const folder = path.dirname(file);
  let inRepository = false;
  for (let current = folder; ; current = path.dirname(current)) {
    if (!isAbsent(path.join(current, ".git"))) {
      inRepository = true;
      break;
    }
    if (path.dirname(current) === current) break;
  }
  if (!inRepository) return true;
  try {
    const { stdout } = await execCommand(
      "git",
      ["-C", folder, "ls-files", "-z", "--", `:(literal)${path.basename(file)}`],
      { timeout: 5_000 },
    );
    return stdout === "";
  } catch {
    return false;
  }
}

export type ScratchOutcome = "deleted" | "gone" | "kept";

/**
 * Deletes `entry.file` only if it is still the very file the agent wrote: same place, same file on
 * disk, same bytes, still untracked by git, still reached without any link. Never deletes a folder.
 */
export async function deleteScratchFile(
  entry: ScratchFile,
  untracked: (file: string) => Promise<boolean> = gitLeavesItAlone,
): Promise<ScratchOutcome> {
  try {
    if (!isScratchName(path.basename(entry.file))) return "kept";
    if (!(await plainPath(entry.root, entry.file))) return "kept";
    if (!(await untracked(entry.file))) return "kept";
    const stats = await lstat(entry.file, { bigint: true });
    if (!plainFile(stats)) return "kept";
    if (String(stats.dev) !== entry.dev || String(stats.ino) !== entry.ino) return "kept";
    if (digest(await readFile(entry.file)) !== entry.sha256) return "kept";
    // Looked at once more, last thing, because the checks above take time.
    if ((await realpath(entry.file)) !== entry.file) return "kept";
    await unlink(entry.file);
    return "deleted";
  } catch (error) {
    return isMissing(error) ? "gone" : "kept";
  }
}
