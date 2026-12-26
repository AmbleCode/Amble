import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { selectPreviewService } from "@/utils/preview-service-selection";

export function selectLaunchService(scripts: readonly WorkspaceScriptPayload[]) {
  return selectPreviewService(scripts);
}

export function filterPreparedWorkspacePlacements(
  placements: readonly SidebarWorkspacePlacement[],
  getWorkspace: (
    serverId: string,
    workspaceId: string,
  ) => Pick<WorkspaceDescriptor, "scripts"> | null,
) {
  const apps = new Map<string, SidebarWorkspacePlacement>();
  for (const placement of placements) {
    const workspace = getWorkspace(placement.serverId, placement.workspaceId);
    if (!workspace || !selectLaunchService(workspace.scripts)) continue;
    // A workspace that belongs to no project is its own app.
    const appKey = placement.projectViewKey ?? placement.workspaceKey;
    const current = apps.get(appKey);
    // Use the app's primary checkout instead of listing each task/worktree as an app.
    // Retain a prepared worktree when the primary checkout has no launch service.
    if (
      !current ||
      (current.workspaceKind !== "local_checkout" && placement.workspaceKind === "local_checkout")
    ) {
      apps.set(appKey, placement);
    }
  }
  return [...apps.values()];
}
