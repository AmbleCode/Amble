// Renames a project's files from the earlier names to Amble's when Amble opens it.
//
// COMPAT(previousProjectNames): the readers still accept the earlier names, for projects that are
// read-only, cannot be renamed safely, or were not opened yet.
//
// Never overwrites, never commits, and never makes a file git was ignoring visible to git.
import { appendFile, link, lstat, mkdir, readdir, rename, rmdir, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { runGitCommand } from "../../../utils/run-git-command.js";

const FILE_RENAMES = [
  ["lyre.json", "amble.json"],
  ["paseo.json", "amble.json"],
] as const;
const FOLDER_RENAMES = [
  [".lyre", ".amble"],
  [".paseo", ".amble"],
] as const;
// The Hub reads its resources by their `.paseo/` path, so that folder stays until it reads both.
const HUB_RESOURCES = ["hub.yml", "hub.toml", "triggers", "workflows"];

export interface ProjectRename {
  from: string;
  to: string;
}

interface Logger {
  info(object: Record<string, unknown>, message: string): void;
  warn(object: Record<string, unknown>, message: string): void;
}

export async function renameEarlierProjectNames(
  directory: string,
  options: { logger: Logger; userHome?: string },
): Promise<ProjectRename[]> {
  const root = path.resolve(directory);
  const renamed: ProjectRename[] = [];
  try {
    // `.lyre`, `.paseo` and `.amble` directly under the person's home are application data,
    // including that of a separately installed Paseo.
    if (root === path.resolve(options.userHome ?? os.homedir())) return renamed;
    // A linked worktree follows its main checkout: renaming here would leave it uncommitted.
    if ((await kind(path.join(root, ".git"))) === "file") return renamed;

    for (const [from, to] of FILE_RENAMES) {
      if ((await kind(path.join(root, from))) !== "file") continue;
      if (await kind(path.join(root, to))) continue;
      await keepIgnored(root, from, to);
      if (await renameFile(path.join(root, from), path.join(root, to))) renamed.push({ from, to });
    }
    for (const [from, to] of FOLDER_RENAMES) {
      renamed.push(...(await renameFolder(root, from, to)));
    }
  } catch (error) {
    // Read-only or otherwise unwritable projects keep working under the earlier names.
    options.logger.warn(
      { directory: root, code: (error as NodeJS.ErrnoException).code },
      "Could not rename earlier project file names",
    );
  }
  if (renamed.length) {
    options.logger.info({ directory: root, renamed }, "Renamed project files to Amble names");
  }
  return renamed;
}

async function kind(file: string): Promise<"file" | "folder" | "link" | null> {
  const stats = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  });
  if (!stats) return null;
  if (stats.isSymbolicLink()) return "link";
  return stats.isDirectory() ? "folder" : "file";
}

/** Atomic and never replaces: a hard link fails if the new name appeared meanwhile. */
async function renameFile(from: string, to: string): Promise<boolean> {
  try {
    await link(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
  await unlink(from);
  return true;
}

async function renameFolder(root: string, from: string, to: string): Promise<ProjectRename[]> {
  const source = path.join(root, from);
  const target = path.join(root, to);
  if ((await kind(source)) !== "folder") return [];
  if (from === ".paseo") {
    for (const name of HUB_RESOURCES) {
      if (await kind(path.join(source, name))) return [];
    }
  }
  if (!(await kind(target))) {
    await keepIgnored(root, from, to);
    await rename(source, target);
    return [{ from, to }];
  }
  if ((await kind(target)) !== "folder") return [];
  // Both folders: move what Amble's does not have yet. Whatever clashes stays where it was.
  const moved: ProjectRename[] = [];
  for (const name of await readdir(source)) {
    if (name === ".gitignore" || (await kind(path.join(target, name)))) continue;
    const before = `${from}/${name}`;
    const after = `${to}/${name}`;
    await keepIgnored(root, before, after);
    await rename(path.join(source, name), path.join(target, name));
    moved.push({ from: before, to: after });
  }
  await rmdir(source).catch(() => {});
  return moved;
}

async function isIgnored(root: string, relative: string): Promise<boolean> {
  try {
    await runGitCommand(["check-ignore", "-q", "--no-index", relative], { cwd: root });
    return true;
  } catch {
    return false;
  }
}

/**
 * If git ignores the earlier name but would not ignore the new one, ignores the new one in the
 * repository's local exclude file first. A credential folder must never become committable.
 */
async function keepIgnored(root: string, from: string, to: string): Promise<void> {
  const folder = (await kind(path.join(root, from))) === "folder";
  // A folder's contents can be ignored while the folder itself is not.
  const contents = folder ? await readdir(path.join(root, from)) : [];
  const pairs: Array<[string, string]> = [
    [from, to],
    ...contents.map((name): [string, string] => [`${from}/${name}`, `${to}/${name}`]),
  ];
  const needed: string[] = [];
  for (const [before, after] of pairs) {
    if ((await isIgnored(root, before)) && !(await isIgnored(root, after)))
      needed.push(`/${after}`);
  }
  if (!needed.length) return;
  const output = await runGitCommand(["rev-parse", "--git-path", "info/exclude"], { cwd: root });
  const exclude = path.resolve(root, output.stdout.trim());
  await mkdir(path.dirname(exclude), { recursive: true });
  await appendFile(
    exclude,
    `\n# Renamed by Amble; ignored under the earlier name\n${needed.join("\n")}\n`,
  );
}
