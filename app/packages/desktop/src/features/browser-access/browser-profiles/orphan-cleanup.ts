import { lstat, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

/**
 * Directory Chromium creates under userData/Partitions for `persist:lyre-browser-profile-<id>` (before the
 * rename) or `persist:amble-browser-profile-<id>` (v0.2.0), and for the same profile's tabs routed
 * through another computer (`paseo-browser-host-<hash>-profile-<id>`).
 */
const PROFILE_DIRECTORY =
  /^(?:(?:lyre|amble)-browser-profile|paseo-profile|paseo-browser-host-[0-9a-f]{16}-profile)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Delete Chromium partition directories of named profiles that are not in the catalog.
 * Run before any session is created: a deleted profile's directory cannot be unlinked while
 * its session lives, and a failed create can leave one behind. Only directories matching the
 * named-profile pattern are considered, so Default (`paseo-browser`), other partitions and
 * every catalogued profile are never touched. Failures are swallowed per entry and nothing
 * but a count leaves this function.
 */
export async function removeOrphanBrowserProfilePartitions(
  partitionsDirectory: string,
  catalogIds: ReadonlySet<string>,
): Promise<number> {
  let entries: string[];
  try {
    entries = await readdir(partitionsDirectory);
  } catch {
    return 0;
  }
  const kept = new Set([...catalogIds].map((id) => id.toLowerCase()));
  let removed = 0;
  for (const entry of entries) {
    const match = PROFILE_DIRECTORY.exec(entry);
    if (!match || kept.has(match[1]!.toLowerCase())) continue;
    const path = join(partitionsDirectory, entry);
    try {
      const stat = await lstat(path);
      if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
      await rm(path, { recursive: true, force: true });
      removed++;
    } catch {
      // Locked or already gone: the next startup retries.
    }
  }
  return removed;
}
