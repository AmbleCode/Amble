import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { normalizeWorkspaceDescriptor, type WorkspaceDescriptor } from "@/stores/session-store";

export type WorkspaceLookupResult =
  | { kind: "found"; workspace: WorkspaceDescriptor }
  | { kind: "notFound" }
  | { kind: "unavailable" };

type WorkspaceLookupClient = Pick<DaemonClient, "fetchWorkspaces">;

/**
 * Asks the host for one workspace by id before the route declares it missing.
 * Uses the existing directory request with its `query` filter, which has always
 * matched workspace ids, so older hosts answer it (an older host that ignores the
 * filter returns more rows; only the exact id counts). Any failure is "unavailable"
 * and the caller falls back to refreshing the full directory.
 */
export async function lookupWorkspaceById(
  client: WorkspaceLookupClient,
  workspaceId: string,
): Promise<WorkspaceLookupResult> {
  try {
    const payload = await client.fetchWorkspaces({ filter: { query: workspaceId } });
    const entry = payload.entries.find((candidate) => candidate.id === workspaceId);
    return entry
      ? { kind: "found", workspace: normalizeWorkspaceDescriptor(entry) }
      : { kind: "notFound" };
  } catch {
    return { kind: "unavailable" };
  }
}
