// Where a folder of the daemon home actually is.
// oxlint-disable-next-line paseo/no-sync-io -- folder lookups are synchronous; one small read per home
import { readFileSync } from "node:fs";
import path from "node:path";

/** Written into the new home by the rename migration; see home-rename-migration.ts. */
export const HOME_MIGRATION_RECORD = "amble-migration.json";

/**
 * Folders the migration leaves where they are, recording their location:
 * - `worktrees`: the person's repository records each one by full path, and build output inside
 *   them does too. Moving them would mean editing the repository.
 * - `claude-accounts` on macOS: Claude Code names its keychain entry after the folder path, so a
 *   moved account would be signed out.
 */
export function isKeptInPlace(name: string): boolean {
  return name === "worktrees" || (name === "claude-accounts" && process.platform === "darwin");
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
