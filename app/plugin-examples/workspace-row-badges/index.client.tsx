// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useWorkspace } from "@amble/plugin/client";
import type { PluginClientContext, PluginWorkspaceRowBadgeItemProps } from "@amble/plugin/client";
import { WorkspaceRowBadge } from "@amble/plugin/client/ui";

function WorkspaceAttention({ workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const status = useWorkspace(workspaceId, (workspace) => workspace.status);
  if (status === "needs_input") {
    return <WorkspaceRowBadge icon="CircleHelp" label="Needs input" tone="warning" />;
  }
  if (status === "failed") {
    return <WorkspaceRowBadge icon="CircleAlert" label="Failed" tone="danger" />;
  }
  return null;
}

export default function contribute(client: PluginClientContext) {
  // Apps older than this API do not have the method, and requirements.amble cannot exclude them.
  if (!client.addWorkspaceRowBadgeItem) return () => {};
  client.addWorkspaceRowBadgeItem({
    id: "attention",
    title: "Workspace attention",
    icon: "CircleAlert",
    Component: WorkspaceAttention,
  });
  return () => {};
}
