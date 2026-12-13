import type { WorkspaceDescriptor } from "@/stores/session-store";
import { PublicLinkMenuItem } from "@/features/remote-routes/public-links/menu-item";
import type { WorkspaceScriptActions } from "./use-workspace-script-actions";

/** Public link entry for a service that is running; nothing for other scripts. */
export function ServicePublicLinkItem({
  script,
  actions,
}: {
  script: WorkspaceDescriptor["scripts"][number];
  actions: WorkspaceScriptActions;
}) {
  const { serverId, workspaceId } = actions;
  if (script.type !== "service" || script.lifecycle !== "running" || !serverId || !workspaceId) {
    return null;
  }
  return (
    <PublicLinkMenuItem
      serverId={serverId}
      workspaceId={workspaceId}
      scriptName={script.scriptName}
    />
  );
}
