// Empties one Bot's own folder. Nothing here is recursive in Node and nothing follows a link: a
// symbolic link or Windows junction is removed as a link, and what it points to is left alone.
import { createHash } from "node:crypto";
import { lstat, readdir, realpath, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { botWorkspaceName } from "../../../../server/session/workspace-provisioning/bot-directory.js";

/** The folder, or a folder above it, is not the plain directory Amble made. Nothing is removed. */
export class BotFolderUnsafeError extends Error {
  constructor() {
    super("BOT_COMPUTER_ERASE_UNSAFE_FOLDER");
  }
}

export interface EraseCount {
  /** Files, links and folders removed. */
  removed: number;
  /** Entries left behind because the system refused, such as a file another program holds open. */
  remaining: number;
}

interface Directory {
  path: string;
  dev: bigint;
  ino: bigint;
}

function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

/** A real directory under exactly this name, or null when there is nothing there. */
async function ownDirectory(path: string): Promise<Directory | null> {
  let stat;
  try {
    stat = await lstat(path, { bigint: true });
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory() || (await realpath(path)) !== path)
    throw new BotFolderUnsafeError();
  return { path, dev: stat.dev, ino: stat.ino };
}

/** Fails when the directory is no longer the one first looked at, so a swapped link is not entered. */
async function assertUnchanged(directory: Directory): Promise<void> {
  const now = await ownDirectory(directory.path);
  if (!now || now.dev !== directory.dev || now.ino !== directory.ino)
    throw new BotFolderUnsafeError();
}

/**
 * The folders this computer holds for one Bot: `<home>/Bots`, the earlier `<home>/bot/Chords`, and
 * any working-file checkpoint copies of them in `<home>/bot/bot-checkpoints`. They are worked out from the Bot's id only; no path from a client or a record is ever used. All
 * of them are checked before anything is removed.
 */
export async function botComputerFolders(paseoHome: string, dotId: string): Promise<string[]> {
  const home = await realpath(paseoHome);
  const name = botWorkspaceName(dotId);
  const folders: string[] = [];
  const copies = createHash("sha256").update(dotId).digest("hex");
  for (const parts of [
    ["Bots", name],
    ["bot", "Chords", name],
    ["bot", "bot-checkpoints", copies],
  ]) {
    let parent = home;
    let present = true;
    for (const part of parts) {
      parent = join(parent, part);
      if (!(await ownDirectory(parent))) {
        present = false;
        break;
      }
    }
    if (present) folders.push(parent);
  }
  return folders;
}

async function attempt(count: EraseCount, remove: () => Promise<void>): Promise<void> {
  try {
    await remove();
    count.removed += 1;
  } catch (error) {
    if (!isMissing(error)) count.remaining += 1;
  }
}

/** Removes a link itself. `rmdir` covers a directory link the system will not `unlink`. */
async function removeLink(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (isMissing(error)) throw error;
    await rmdir(path);
  }
}

async function emptyDirectory(
  directory: Directory,
  device: bigint,
  count: EraseCount,
): Promise<void> {
  let names: string[];
  try {
    names = await readdir(directory.path);
  } catch (error) {
    if (!isMissing(error)) count.remaining += 1;
    return;
  }
  // The names are only used if they were read from the directory that was checked.
  await assertUnchanged(directory);
  for (const name of names) {
    await assertUnchanged(directory);
    const path = join(directory.path, name);
    let stat;
    try {
      stat = await lstat(path, { bigint: true });
    } catch (error) {
      if (!isMissing(error)) count.remaining += 1;
      continue;
    }
    if (stat.isSymbolicLink()) {
      await attempt(count, () => removeLink(path));
    } else if (!stat.isDirectory()) {
      // A hard link loses this name only; the file stays wherever else it is named.
      await attempt(count, () => unlink(path));
    } else {
      // Another disk, or a mount the system does not call a link, is never entered.
      const real = await realpath(path).catch(() => null);
      if (stat.dev === device && real === path)
        await emptyDirectory({ path, dev: stat.dev, ino: stat.ino }, device, count);
      // Removes the folder, or the mount point itself; it fails while anything is inside.
      await attempt(count, () => rmdir(path));
    }
  }
}

/** Removes everything inside each folder. The folders stay, so the Bot's workspace still opens. */
export async function emptyBotFolders(folders: readonly string[]): Promise<EraseCount> {
  const count: EraseCount = { removed: 0, remaining: 0 };
  for (const folder of folders) {
    const directory = await ownDirectory(folder);
    if (directory) await emptyDirectory(directory, directory.dev, count);
  }
  return count;
}
