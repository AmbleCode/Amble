// Renames a project's files from the earlier names to Amble's when Amble opens it.
//
// COMPAT(previousProjectNames): the readers still accept the earlier names, for projects that are
// read-only, cannot be renamed safely, or were not opened yet.
//
// Never overwrites, never commits, and never makes a file git was ignoring visible to git.
import {
  appendFile,
  link,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rmdir,
  unlink,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DAEMON_HOME_MARKERS, isDaemonConfigText } from "../../../server/amble-home.js";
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
// A folder holding any of these is, or was, a computer's data home, whatever it is called: a
// custom AMBLE_HOME, or another Amble or Paseo install's, can sit inside an opened folder.
// A home can also sit a few folders down, as in `<project>/.paseo/dev/home`.
const DATA_HOME_DEPTH = 3;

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
  options: { logger: Logger; userHome?: string; daemonHome?: string },
): Promise<ProjectRename[]> {
  const root = path.resolve(directory);
  const renamed: ProjectRename[] = [];
  try {
    // `.lyre`, `.paseo` and `.amble` directly under the person's home are application data,
    // including that of a separately installed Paseo.
    if (await sameFolder(root, options.userHome ?? os.homedir())) return renamed;
    // A linked worktree follows its main checkout: renaming here would leave it uncommitted.
    if ((await kind(path.join(root, ".git"))) === "file") return renamed;

    for (const [from, to] of FILE_RENAMES) {
      if ((await kind(path.join(root, from))) !== "file") continue;
      if (await kind(path.join(root, to))) continue;
      await keepIgnored(root, from, to);
      if (await renameFile(path.join(root, from), path.join(root, to))) renamed.push({ from, to });
    }
    for (const [from, to] of FOLDER_RENAMES) {
      renamed.push(...(await renameFolder(root, from, to, options.daemonHome)));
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

/** The same folder however it is spelled: through links, or in another case. */
async function sameFolder(left: string, right: string): Promise<boolean> {
  const identify = async (folder: string) =>
    comparable(await realpath(folder).catch(() => path.resolve(folder)));
  return (await identify(left)) === (await identify(right));
}

/** Windows and macOS file systems ignore case by default. */
function comparable(file: string): string {
  return process.platform === "linux" ? file : file.toLowerCase();
}

/**
 * Whether `home` is `folder` or inside it, as written or through links. This covers the running
 * daemon's home at any depth, whatever it holds.
 */
async function contains(folder: string, home: string): Promise<boolean> {
  const forms = async (file: string) =>
    [path.resolve(file), await realpath(file).catch(() => path.resolve(file))].map(comparable);
  const homes = await forms(home);
  return (await forms(folder)).some((outer) =>
    homes.some((inner) => inner === outer || inner.startsWith(outer + path.sep)),
  );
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

async function renameFolder(
  root: string,
  from: string,
  to: string,
  daemonHome: string | undefined,
): Promise<ProjectRename[]> {
  const source = path.join(root, from);
  const target = path.join(root, to);
  if ((await kind(source)) !== "folder") return [];
  for (const folder of [source, target]) {
    if (daemonHome && (await contains(folder, daemonHome))) return [];
    if (await holdsDataHome(folder)) return [];
  }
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

/** Whether moving `folder` would move a data home: itself, or one below it. */
async function holdsDataHome(folder: string, depth = DATA_HOME_DEPTH): Promise<boolean> {
  if ((await kind(folder)) !== "folder") return false;
  const entries = await readdir(folder, { withFileTypes: true });
  if (await marksDataHome(folder, entries)) return true;
  for (const entry of entries) {
    const child = path.join(folder, entry.name);
    // A linked home is looked at where it points, but never walked into.
    if (entry.isSymbolicLink()) {
      const linked = await readdir(child, { withFileTypes: true }).catch(() => []);
      if (await marksDataHome(child, linked)) return true;
    } else if (depth > 0 && entry.isDirectory() && (await holdsDataHome(child, depth - 1))) {
      return true;
    }
  }
  return false;
}

async function marksDataHome(folder: string, entries: { name: string }[]): Promise<boolean> {
  if (entries.some((entry) => DAEMON_HOME_MARKERS.has(entry.name))) return true;
  if (!entries.some((entry) => entry.name === "config.json")) return false;
  const text = await readFile(path.join(folder, "config.json"), "utf8").catch(() => "");
  return isDaemonConfigText(text);
}

/** Which of these paths git ignores. */
async function ignoredPaths(root: string, paths: string[]): Promise<Set<string>> {
  const ignored = new Set<string>();
  for (let start = 0; start < paths.length; start += 100) {
    try {
      const { stdout } = await runGitCommand(
        [
          "-c",
          "core.quotePath=false",
          "check-ignore",
          "--no-index",
          "--",
          ...paths.slice(start, start + 100),
        ],
        { cwd: root },
      );
      for (const name of stdout.split(/\r?\n/)) if (name) ignored.add(name);
    } catch {
      // Git exits with 1 when none are ignored, and fails outside a repository.
    }
  }
  return ignored;
}

/** `from` and everything below it, relative to the project. Links are listed, not entered. */
async function pathsBelow(root: string, from: string): Promise<string[]> {
  const found = [from];
  if ((await kind(path.join(root, from))) !== "folder") return found;
  for (const name of await readdir(path.join(root, from))) {
    found.push(...(await pathsBelow(root, `${from}/${name}`)));
    // Too many to check: leave the project under its earlier names.
    if (found.length > 5000) throw Object.assign(new Error("Too many files"), { code: "E2BIG" });
  }
  return found;
}

/** Ignore rules that name the earlier path, rewritten for the new one. */
async function carriedRules(
  root: string,
  exclude: string,
  from: string,
  to: string,
): Promise<string[]> {
  const [top, newTop] = [from.split("/")[0]!, to.split("/")[0]!];
  // Only a whole name, not one that merely starts with it.
  const named = new RegExp(`(^!?|/)${top.replaceAll(".", "\\.")}(?=/|$)`, "g");
  const rules: string[] = [];
  for (const file of [path.join(root, ".gitignore"), exclude]) {
    const text = await readFile(file, "utf8").catch(() => "");
    for (const line of text.split(/\r?\n/)) {
      const rule = line.trim();
      const carried = rule.replace(named, `$1${newTop}`);
      if (!rule.startsWith("#") && carried !== rule) rules.push(carried);
    }
  }
  return rules;
}

/**
 * If git ignores something under the earlier name, ignores it under the new one too, in the
 * repository's local exclude file, before anything moves. Rules that name the earlier path are
 * carried over as well, so files written later stay ignored. A credential folder must never
 * become committable.
 */
async function keepIgnored(root: string, from: string, to: string): Promise<void> {
  let exclude: string;
  try {
    const output = await runGitCommand(["rev-parse", "--git-path", "info/exclude"], { cwd: root });
    exclude = path.resolve(root, output.stdout.trim());
  } catch {
    return; // Not a git repository: nothing can be committed.
  }
  const paths = await pathsBelow(root, from);
  const renamed = (name: string) => `${to}${name.slice(from.length)}`;
  const before = await ignoredPaths(root, paths);
  const after = await ignoredPaths(root, paths.map(renamed));
  const existing = (await readFile(exclude, "utf8").catch(() => "")).split(/\r?\n/);
  const needed = [
    ...(await carriedRules(root, exclude, from, to)),
    ...paths
      .filter((name) => before.has(name) && !after.has(renamed(name)))
      .map((name) => `/${renamed(name)}`),
  ].filter((rule, index, all) => !existing.includes(rule) && all.indexOf(rule) === index);
  if (!needed.length) return;
  await mkdir(path.dirname(exclude), { recursive: true });
  await appendFile(
    exclude,
    `\n# Renamed by Amble; ignored under the earlier name\n${needed.join("\n")}\n`,
  );
}
