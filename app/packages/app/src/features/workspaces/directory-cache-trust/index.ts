import type { CachedDirectory, DirectoryCheckpoint } from "@/runtime/replica-cache";

/**
 * Returns the saved directory cursors only when the saved rows they describe are all present.
 *
 * A host answers a saved cursor with the changes after it, so a cursor saved without its rows
 * leaves those rows missing for as long as that host keeps running. Installed 0.2.2 desktops
 * held checkpoints for owner LAN computers whose project rows were gone: every workspace of
 * those computers had no project to list under and the sidebar showed none of them. A cached
 * workspace whose project row is missing proves the saved directory incomplete; resuming
 * without cursors makes the host send full snapshots, and that refresh rewrites the cache.
 */
export function trustedDirectoryCheckpoint(
  cached: Pick<CachedDirectory, "workspaces" | "projects" | "checkpoint">,
): DirectoryCheckpoint | undefined {
  if (!cached.checkpoint) return undefined;
  for (const workspace of cached.workspaces.values()) {
    if (workspace.projectId && !cached.projects.has(workspace.projectId)) return undefined;
  }
  return cached.checkpoint;
}
