// Moves folders the home migration left behind into the home, once nothing else holds their paths.
//
// COMPAT(previousHome): the previous folder is read and never modified or deleted. The switch is
// the migration record: until it changes, every reader still uses the previous folder.
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { HOME_MIGRATION_RECORD } from "./home-folder.js";
import { stageHome, verifyStagedFiles, type HomeRenameOptions } from "./home-rename-migration.js";
import { acquirePidLock, PidLockError, releasePidLock } from "./pid-lock.js";

/**
 * Plugins and add-ons: their full paths are saved only in `config.json`. Every other kept folder
 * holds chats, accounts or git worktrees, which remember their folder in ways this does not move.
 */
const MOVABLE = ["addons", "plugins"];
/** Marks a folder this made, so that an interrupted switch can be finished and nothing else used. */
const COPIED_MARKER = ".amble-moved";

export type KeptFolderResult =
  | { outcome: "not-needed" }
  | { outcome: "deferred-running" }
  | { outcome: "failed"; reason: string }
  | { outcome: "moved"; folders: string[] };

interface MigrationRecord {
  keptInPlace?: Record<string, string>;
}

interface ConfigFile {
  plugins?: Record<string, { path?: unknown }>;
}

export async function moveKeptFolders(
  home: string,
  options: Pick<HomeRenameOptions, "log" | "onFileStaged"> = {},
): Promise<KeptFolderResult> {
  const log = options.log ?? ((message: string) => process.stderr.write(`${message}\n`));
  const recordPath = path.join(home, HOME_MIGRATION_RECORD);
  try {
    const record = await readJson<MigrationRecord>(recordPath);
    const names = MOVABLE.filter((name) => record?.keptInPlace?.[name]);
    if (!record || !names.length) return { outcome: "not-needed" };
    try {
      await acquirePidLock(home, null, { ownerPid: process.pid });
    } catch (error) {
      if (error instanceof PidLockError && error.existingLock) {
        return { outcome: "deferred-running" };
      }
      throw error;
    }
    try {
      return await moveAll(home, record, names, options.onFileStaged, log);
    } finally {
      await releasePidLock(home, { ownerPid: process.pid });
    }
  } catch (error) {
    // Only the error code: messages can quote file contents.
    const reason = (error as NodeJS.ErrnoException)?.code ?? "UNKNOWN";
    log(`Amble home: could not move the remaining folders (${reason}); retrying next start.`);
    return { outcome: "failed", reason };
  }
}

async function moveAll(
  home: string,
  record: MigrationRecord,
  names: readonly string[],
  onFileStaged: HomeRenameOptions["onFileStaged"],
  log: (message: string) => void,
): Promise<KeptFolderResult> {
  const moved: { name: string; from: string; to: string }[] = [];
  for (const name of names) {
    const from = record.keptInPlace![name]!;
    const to = path.join(home, name);
    if (await copyFolder(from, to, onFileStaged)) moved.push({ name, from, to });
    else log(`Amble home: ${to} already holds other files, so ${from} stays in use.`);
  }
  if (!moved.length) return { outcome: "not-needed" };

  const configPath = path.join(home, "config.json");
  const config = await readJson<ConfigFile>(configPath);
  let changed = false;
  for (const plugin of Object.values(config?.plugins ?? {})) {
    if (typeof plugin.path !== "string") continue;
    for (const { from, to } of moved) {
      const next = relocated(plugin.path, from, to);
      if (next === plugin.path) continue;
      plugin.path = next;
      changed = true;
      break;
    }
  }
  // Saved paths first. A stop between these two writes is finished by the next start, which
  // runs before anything reads either.
  if (config && changed) await writeJson(configPath, config);
  for (const { name } of moved) delete record.keptInPlace![name];
  await writeJson(path.join(home, HOME_MIGRATION_RECORD), record);
  const folders = moved.map(({ name }) => name);
  log(
    `Amble home: moved ${folders.join(", ")} into ${home}. The previous copies were not changed.`,
  );
  return { outcome: "moved", folders };
}

/** False when the destination holds something this did not put there. */
async function copyFolder(
  from: string,
  to: string,
  onFileStaged: HomeRenameOptions["onFileStaged"],
): Promise<boolean> {
  if (!(await lstat(from).catch(() => null))?.isDirectory()) return false;
  const existing = await lstat(to).catch(() => null);
  if (existing) {
    // The rename below is atomic, so a marked folder is a finished copy. It is still compared.
    if (!(await lstat(path.join(to, COPIED_MARKER)).catch(() => null))) return false;
    await verifyStagedFiles(from, to, await filesBelow(from));
    return true;
  }
  const staging = `${to}.moving`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { mode: 0o700 });
  try {
    // Links that point inside the folder follow it to the new place.
    const staged = await stageHome(from, staging, onFileStaged, (link) =>
      relocated(link, from, to),
    );
    await verifyStagedFiles(from, staging, staged.files);
    await writeFile(path.join(staging, COPIED_MARKER), "");
    await rename(staging, to);
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  return true;
}

async function filesBelow(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));
}

/** `target` under `to` when it is `from` or inside it; otherwise unchanged. */
function relocated(target: string, from: string, to: string): string {
  if (!path.isAbsolute(target)) return target;
  const inside = path.relative(from, target);
  if (inside === "") return to;
  if (inside.startsWith("..") || path.isAbsolute(inside)) return target;
  return path.join(to, inside);
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, file);
}
