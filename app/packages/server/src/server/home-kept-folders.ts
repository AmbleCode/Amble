// Moves folders the home migration left behind into the home, once nothing else holds their paths.
//
// COMPAT(previousHome): the previous folder is read and never modified or deleted. The switch is
// the migration record: until it changes, every reader still uses the previous folder.
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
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
    const move = () => moveAll(home, record, names, options.onFileStaged, log);
    const previous = path.dirname(record.keptInPlace![names[0]!]!);
    // Locking a folder creates it, and a previous home that was deleted stays deleted.
    const previousExists = await isDirectory(previous);
    return await whileUnused(home, () => (previousExists ? whileUnused(previous, move) : move()));
  } catch (error) {
    // Only the error code: messages can quote file contents.
    const reason = (error as NodeJS.ErrnoException)?.code ?? "UNKNOWN";
    log(`Amble home: could not move the remaining folders (${reason}); retrying next start.`);
    return { outcome: "failed", reason };
  }
}

/** Holds the daemon lock of `home`, so that no daemon can write there while `move` runs. */
async function whileUnused(
  home: string,
  move: () => Promise<KeptFolderResult>,
): Promise<KeptFolderResult> {
  try {
    await acquirePidLock(home, null, { ownerPid: process.pid });
  } catch (error) {
    if (error instanceof PidLockError && error.existingLock) return { outcome: "deferred-running" };
    throw error;
  }
  try {
    return await move();
  } finally {
    await releasePidLock(home, { ownerPid: process.pid });
  }
}

async function moveAll(
  home: string,
  record: MigrationRecord,
  names: readonly string[],
  onFileStaged: HomeRenameOptions["onFileStaged"],
  log: (message: string) => void,
): Promise<KeptFolderResult> {
  const folders = names.map((name) => ({
    name,
    from: record.keptInPlace![name]!,
    to: path.join(home, name),
  }));
  // The record still names the previous folder, so a copy of ours is from an attempt that did
  // not finish and may be out of date: copy again. Without the previous folder it is the only one.
  const stale = [];
  const remaining = new Set<string>();
  for (const folder of folders) {
    if (!(await isOurCopy(folder.to))) continue;
    if (await isDirectory(folder.from)) stale.push(folder);
    else remaining.add(folder.name);
  }
  const configPath = path.join(home, "config.json");
  const saved = await readJson<ConfigFile>(configPath);
  if (saved && repoint(saved, stale, "back")) await writeJson(configPath, saved);
  for (const { to } of stale) await discard(to);

  const moved = [];
  for (const folder of folders) {
    if (remaining.has(folder.name) || (await copyFolder(folder.from, folder.to, onFileStaged)))
      moved.push(folder);
    else log(`Amble home: ${folder.to} is not a copy made here, so ${folder.from} stays in use.`);
  }
  if (!moved.length) return { outcome: "not-needed" };

  await switchOver(home, record, moved);
  const movedNames = moved.map(({ name }) => name);
  log(
    `Amble home: moved ${movedNames.join(
      ", ",
    )} into ${home}. The previous copies were not changed.`,
  );
  return { outcome: "moved", folders: movedNames };
}

interface Folder {
  name: string;
  from: string;
  to: string;
}

/** Saves the new plugin paths and the record together, or leaves both naming the old folders. */
async function switchOver(
  home: string,
  record: MigrationRecord,
  moved: readonly Folder[],
): Promise<void> {
  const configPath = path.join(home, "config.json");
  // Read now: commands that work without a daemon may have saved it during the copy.
  const config = await readJson<ConfigFile>(configPath);
  const changed = config !== null && repoint(config, moved, "forward");
  for (const { name } of moved) delete record.keptInPlace![name];
  // Both files are written out before either is replaced, so a full disk changes nothing.
  const saveRecord = await prepareJson(path.join(home, HOME_MIGRATION_RECORD), record);
  if (changed) await writeJson(configPath, config);
  try {
    await saveRecord();
  } catch (error) {
    if (changed) {
      repoint(config, moved, "back");
      await writeJson(configPath, config).catch(() => {});
    }
    throw error;
  }
}

/** Rewrites saved plugin paths between the previous folders and the new ones. */
function repoint(
  config: ConfigFile,
  folders: readonly Folder[],
  direction: "forward" | "back",
): boolean {
  let changed = false;
  for (const plugin of Object.values(config.plugins ?? {})) {
    if (typeof plugin.path !== "string") continue;
    for (const { from, to } of folders) {
      const next: string =
        direction === "forward"
          ? relocated(plugin.path, from, to)
          : relocated(plugin.path, to, from);
      if (next === plugin.path) continue;
      plugin.path = next;
      changed = true;
      break;
    }
  }
  return changed;
}

async function isDirectory(folder: string): Promise<boolean> {
  return (await lstat(folder).catch(() => null))?.isDirectory() ?? false;
}

async function isOurCopy(folder: string): Promise<boolean> {
  return (await lstat(path.join(folder, COPIED_MARKER)).catch(() => null)) !== null;
}

/** Removes a copy made here. Renamed away first, so that a stop cannot leave it half there. */
async function discard(folder: string): Promise<void> {
  const staging = `${folder}.moving`;
  await rm(staging, { recursive: true, force: true });
  await rename(folder, staging);
  await rm(staging, { recursive: true, force: true });
}

/** False when the destination holds something this did not put there. */
async function copyFolder(
  from: string,
  to: string,
  onFileStaged: HomeRenameOptions["onFileStaged"],
): Promise<boolean> {
  if (!(await isDirectory(from))) return false;
  if (await lstat(to).catch(() => null)) return false;
  const staging = `${to}.moving`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { mode: 0o700 });
  try {
    // Links that point inside the folder follow it to the new place.
    const staged = await stageHome(from, staging, onFileStaged, {
      relocate: (destination) => relocated(destination, from, to),
    });
    await verifyStagedFiles(from, staging, staged.files);
    await writeFile(path.join(staging, COPIED_MARKER), "");
    await rename(staging, to);
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
  return true;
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
  await (
    await prepareJson(file, value)
  )();
}

/** Writes `value` beside `file` and returns the step that puts it in place. */
async function prepareJson(file: string, value: unknown): Promise<() => Promise<void>> {
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, {
    mode: 0o600,
  });
  return () => rename(temporary, file);
}
