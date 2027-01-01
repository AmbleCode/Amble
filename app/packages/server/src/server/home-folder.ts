// Where a folder of the daemon home actually is.
// oxlint-disable-next-line paseo/no-sync-io -- folder lookups are synchronous; one small read per home
import { readFileSync } from "node:fs";
import path from "node:path";

/** Written into the new home by the rename migration; see home-rename-migration.ts. */
export const HOME_MIGRATION_RECORD = "amble-migration.json";

/**
 * Folders whose contents are recorded elsewhere by absolute path (git worktree metadata, chat
 * working directories, plugin install paths, provider account homes). Copying them would orphan
 * those records, so the migration leaves them where they are and records their location.
 * `*-accounts` folders are covered by pattern.
 */
const KEPT_IN_PLACE = new Set(["worktrees", "chat-workspaces", "plugins", "addons"]);

export function isKeptInPlace(name: string): boolean {
  return KEPT_IN_PLACE.has(name) || name.endsWith("-accounts");
}

const records = new Map<string, Readonly<Record<string, string>>>();

function readKeptFolders(home: string): Readonly<Record<string, string>> {
  const cached = records.get(home);
  if (cached) return cached;
  let kept: Record<string, string> = {};
  try {
    const record = JSON.parse(readFileSync(path.join(home, HOME_MIGRATION_RECORD), "utf8")) as {
      keptInPlace?: Record<string, unknown>;
    };
    for (const [name, location] of Object.entries(record.keptInPlace ?? {})) {
      if (typeof location === "string" && path.isAbsolute(location)) kept[name] = location;
    }
  } catch (error) {
    // A home that was never migrated has no record. Anything else must not silently
    // move the person's worktrees or accounts to an empty folder.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return {};
  }
  records.set(home, kept);
  return kept;
}

/** `<home>/<name>`, or the place the rename migration left that folder. */
export function resolveHomeFolder(home: string, name: string): string {
  return readKeptFolders(path.resolve(home))[name] ?? path.join(home, name);
}
