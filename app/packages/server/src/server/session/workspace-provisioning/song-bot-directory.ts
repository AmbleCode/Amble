import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { lstat, mkdir, readdir, realpath, rmdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";

const pending = new Map<string, Promise<unknown>>();
const homesByHome = new Map<string, readonly string[]>();
/** `<home>/Bots` folders seen holding Amble's marker, filled by the asynchronous checks below. */
const markedFolders = new Set<string>();

/**
 * New Bot folders go in `<home>/Bots`. Folders made before that are in `<home>/song/Chords` and
 * keep being used until the Owner moves them. `Bots` cannot live under `song`, where `song/bots`
 * is the same folder on Windows and macOS.
 */
const BOTS_FOLDER = "Bots";
const EARLIER_FOLDER = ["song", "Chords"] as const;
/** Marks `<home>/Bots` as made by Amble, so a folder someone else keeps there is never used. */
export const BOTS_FOLDER_MARKER = ".amble-bots";
const MARKER_TEXT = "Amble keeps the folders your Bots work in here, one folder for each Bot.\n";
const BOT_FOLDER_NAME = /^bot-[0-9a-f]{40}$/;
const SYSTEM_FILES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

/** Stable host directory name for one Chords bot; never derived from a user project path. */
export function botWorkspaceName(dotId: string): string {
  return `bot-${createHash("sha256").update(dotId).digest("hex").slice(0, 40)}`;
}

/**
 * True for the host storage that backs Bot workspaces: the earlier folder and everything in it, and
 * an Amble-made `Bots` folder with its Bot folders. Such a project is not a user project: it must
 * never appear in the project list or an empty-project row.
 */
export function isBotProjectRoot(paseoHome: string, projectRoot: string): boolean {
  const candidate = resolve(projectRoot);
  return botHomes(paseoHome).some((home) => {
    const earlier = relative(resolve(home, ...EARLIER_FOLDER), candidate);
    if (earlier === "" || (!earlier.startsWith("..") && !isAbsolute(earlier))) return true;
    const folder = resolve(home, BOTS_FOLDER);
    const inside = relative(folder, candidate);
    return (inside === "" || BOT_FOLDER_NAME.test(inside)) && markedFolders.has(folder);
  });
}

/** The folders that hold Bot folders, the one new Bots use first. */
export function botStorageFolders(paseoHome: string): readonly string[] {
  const homes = botHomes(paseoHome);
  return [
    ...homes.map((home) => resolve(home, BOTS_FOLDER)),
    ...homes.map((home) => resolve(home, ...EARLIER_FOLDER)),
  ];
}

function botHomes(paseoHome: string): readonly string[] {
  const key = resolve(paseoHome);
  const cached = homesByHome.get(key);
  if (cached) return cached;
  const homes = new Set<string>([key]);
  try {
    homes.add(realpathSync.native(key));
  } catch {
    // An absent home still resolves symbolically; provisioning reports the real failure.
  }
  const found = [...homes];
  homesByHome.set(key, found);
  return found;
}

/**
 * Reuses one hidden background directory per Bot beneath the configured host data owner. A bot is
 * workspace-agnostic: this directory carries no user project. A Bot that already has a folder keeps
 * it, wherever it is. `reportFolderInUse` runs when `<home>/Bots` belongs to someone else and a new
 * Bot is placed in the earlier folder instead.
 */
export async function provisionBotWorkspaceDirectory<T>(
  paseoHome: string,
  dotId: string,
  provision: (cwd: string) => Promise<T>,
  isRegistered: (cwd: string) => Promise<boolean>,
  reportFolderInUse: (folder: string) => void = () => {},
): Promise<T> {
  if (!isAbsolute(paseoHome) || dotId.trim().length === 0 || dotId.length > 120) {
    throw new Error("SONG_BOT_WORKSPACE_CREATE_FAILED");
  }
  const home = await realpath(paseoHome);
  const key = `${home}\u0000${dotId}`;
  const previous = pending.get(key) ?? Promise.resolve();
  const operation = previous
    .catch(() => {})
    .then(async () => {
      const root = await botFolderRoot(home, dotId, isRegistered, reportFolderInUse);
      return provisionBotDirectory(root, dotId, provision, isRegistered);
    });
  pending.set(key, operation);
  try {
    return await operation;
  } finally {
    if (pending.get(key) === operation) pending.delete(key);
  }
}

async function botFolderRoot(
  home: string,
  dotId: string,
  isRegistered: (cwd: string) => Promise<boolean>,
  reportFolderInUse: (folder: string) => void,
): Promise<string> {
  const folder = join(home, BOTS_FOLDER);
  const earlier = join(home, ...EARLIER_FOLDER);
  const name = botWorkspaceName(dotId);
  // What the saved records point at decides, the newer folder first: a second one in the earlier
  // folder came from running an older release in between. A folder no record points at only
  // decides when neither is saved, so a copy left behind by a move never takes over.
  if (await isRegistered(join(folder, name))) return folder;
  if (await isRegistered(join(earlier, name))) return earlier;
  if ((await isMarked(folder)) && (await exists(join(folder, name)))) return folder;
  if (await exists(join(earlier, name))) return earlier;
  if (await claimBotsFolder(folder, isRegistered)) return folder;
  reportFolderInUse(folder);
  return earlier;
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw new Error("SONG_BOT_WORKSPACE_CREATE_FAILED", { cause: error });
  }
}

/** A real directory under exactly this name: not a file, a link or another spelling of the name. */
async function isOwnDirectory(path: string): Promise<boolean> {
  if (!(await exists(path))) return false;
  const stat = await lstat(path);
  return stat.isDirectory() && !stat.isSymbolicLink() && (await realpath(path)) === path;
}

async function isMarked(folder: string): Promise<boolean> {
  const marked =
    (await isOwnDirectory(folder)) &&
    (await exists(join(folder, BOTS_FOLDER_MARKER))) &&
    (await lstat(join(folder, BOTS_FOLDER_MARKER))).isFile();
  if (marked) markedFolders.add(resolve(folder));
  else markedFolders.delete(resolve(folder));
  return marked;
}

/** Reads whether each `<home>/Bots` is Amble's, so project lists know it before any Bot starts. */
export async function primeBotsFolderMarkers(paseoHome: string): Promise<void> {
  for (const home of botHomes(paseoHome))
    await isMarked(resolve(home, BOTS_FOLDER)).catch(() => false);
}

/**
 * Takes `<home>/Bots` when it is Amble's to use: absent, already marked, holding only Bot folders,
 * or empty and not opened by anyone as a project or workspace. Anything else is left untouched.
 */
export async function claimBotsFolder(
  folder: string,
  isRegistered: (cwd: string) => Promise<boolean>,
): Promise<boolean> {
  await mkdir(folder, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  if (!(await isOwnDirectory(folder))) return false;
  if (await isMarked(folder)) return true;
  const entries = (await readdir(folder)).filter((entry) => !SYSTEM_FILES.has(entry));
  if (entries.some((entry) => !BOT_FOLDER_NAME.test(entry) && entry !== BOTS_FOLDER_MARKER))
    return false;
  if (entries.length === 0 && (await isRegistered(folder))) return false;
  await writeFile(join(folder, BOTS_FOLDER_MARKER), MARKER_TEXT, {
    flag: "wx",
    mode: 0o600,
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  return isMarked(folder);
}

async function provisionBotDirectory<T>(
  root: string,
  dotId: string,
  provision: (cwd: string) => Promise<T>,
  isRegistered: (cwd: string) => Promise<boolean>,
): Promise<T> {
  await mkdir(root, { recursive: true, mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  if ((await realpath(root)) !== root) throw new Error("SONG_BOT_WORKSPACE_CREATE_FAILED");
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error("SONG_BOT_WORKSPACE_CREATE_FAILED");
  }
  const cwd = join(root, botWorkspaceName(dotId));
  let created = true;
  await mkdir(cwd, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
    created = false;
  });
  const cwdStat = await lstat(cwd);
  if (!cwdStat.isDirectory() || cwdStat.isSymbolicLink()) {
    throw new Error("SONG_BOT_WORKSPACE_CREATE_FAILED");
  }
  try {
    return await provision(cwd);
  } catch (error) {
    if (created && !(await isRegistered(cwd).catch(() => true))) await rmdir(cwd).catch(() => {});
    throw error;
  }
}
