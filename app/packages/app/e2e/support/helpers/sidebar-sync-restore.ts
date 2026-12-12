import type { SidebarSyncEntries } from "@getpaseo/protocol/sidebar-sync";
import type { SeedDaemonClient } from "./seed-client";

/** The computer's shared sidebar choices, or null when this host does not sync them. */
export async function readSidebarSync(
  client: SeedDaemonClient,
): Promise<SidebarSyncEntries | null> {
  try {
    return (await client.exchangeSidebarSync({})).entries;
  } catch (error) {
    if (error instanceof Error && error.message === "SIDEBAR_SYNC_UNAVAILABLE") return null;
    throw error;
  }
}

/**
 * Puts the computer's sidebar choices (grouping, sort, filters, folded sections) back as they were.
 * Entries cannot be deleted, so a choice that did not exist before is written as null, which a
 * fresh browser reads as the default.
 */
export async function restoreSidebarSync(
  client: SeedDaemonClient,
  before: SidebarSyncEntries,
): Promise<void> {
  const after = await readSidebarSync(client);
  if (!after) return;
  const changes: SidebarSyncEntries = {};
  for (const [key, entry] of Object.entries(after)) {
    const value = before[key]?.value ?? null;
    if (JSON.stringify(value) === JSON.stringify(entry.value)) continue;
    changes[key] = { value, clock: entry.clock + 1, sourceId: entry.sourceId };
  }
  if (Object.keys(changes).length > 0) await client.exchangeSidebarSync(changes);
}
