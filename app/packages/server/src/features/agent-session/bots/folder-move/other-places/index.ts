// Where else a moved Bot's folder has been. Saved conversations and checkpoints name the folder
// they were made in, so a Bot that moved (or moved back) is still known by its other place. This
// widens what may be resumed, so only the host's own Amble folder is believed, and the other place
// is never reached through a link.
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { BOT_FOLDER_NAME, BotFolderJournalSchema, journalFile } from "../journal.js";

/** The matching path in a Bot's other place, or nothing. */
export type OtherBotFolders = (folder: string) => Promise<string[]>;

/** A host that does not say which Amble folder is its own accepts no other place. */
export const noOtherBotFolders: OtherBotFolders = async () => [];

const SWITCHED = new Set(["switching", "moved", "moved_back"]);
const BOTS = ["Bots"];
const EARLIER = ["song", "Chords"];

const same = (left: string, right: string) =>
  process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;

const missing = (error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return null;
  throw error;
};

/**
 * Whether each folder on the way down is a real folder that resolves to itself, as far as the way
 * exists. A folder that was removed is fine; a link or a file anywhere on the way is not.
 */
async function reachedWithoutLinks(home: string, parts: readonly string[]): Promise<boolean> {
  let at = home;
  for (const part of parts) {
    at = path.join(at, part);
    const found = await lstat(at).catch(missing);
    if (!found) return true;
    if (!found.isDirectory() || !same(await realpath(at), at)) return false;
  }
  return true;
}

async function otherPlace(ambleHome: string, folder: string): Promise<string[]> {
  const home = await realpath(ambleHome);
  const here = (await realpath(folder).catch(missing)) ?? path.resolve(folder);
  const inside = path.relative(home, here);
  if (path.isAbsolute(inside)) return [];
  const parts = inside.split(path.sep);
  const from = [BOTS, EARLIER].find(
    (place) =>
      place.every((part, index) => same(parts[index] ?? "", part)) &&
      BOT_FOLDER_NAME.test(parts[place.length] ?? ""),
  );
  if (!from) return [];
  const [name, ...rest] = parts.slice(from.length);
  const journal = BotFolderJournalSchema.parse(
    JSON.parse(await readFile(journalFile(home), "utf8")),
  );
  if (!SWITCHED.has(journal.bots[name!]?.state ?? "")) return [];
  const other = [...(from === BOTS ? EARLIER : BOTS), name!, ...rest];
  return (await reachedWithoutLinks(home, other)) ? [path.join(home, ...other)] : [];
}

/**
 * Only the journal in `ambleHome` decides, for folders inside it: a folder elsewhere that merely
 * looks alike gives no other place, and neither does anything that cannot be checked.
 */
export function botFolderPlaces(ambleHome: string): OtherBotFolders {
  return (folder) => otherPlace(ambleHome, folder).catch(() => []);
}
