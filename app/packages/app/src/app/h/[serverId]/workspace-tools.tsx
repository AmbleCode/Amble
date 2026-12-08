import { Redirect, useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import {
  WorkspaceToolsScreen,
  parseWorkspaceTool,
} from "@/features/workspaces/workspace-management";
import { WORKSPACE_TOOLS_SHOWN } from "@/features/workspaces/workspace-management/shown";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

export default function WorkspaceToolsRoute() {
  const params = useLocalSearchParams<{ serverId?: string; workspaceId?: string; tool?: string }>();
  const boundedId = (value: unknown) =>
    typeof value === "string" && value.length <= 256 ? value : "";
  const serverId = boundedId(params.serverId);
  const workspaceId = boundedId(params.workspaceId);
  // A saved or shared link lands on its workspace while the screen is hidden.
  if (!WORKSPACE_TOOLS_SHOWN) {
    return <Redirect href={buildHostWorkspaceRoute(serverId, workspaceId)} />;
  }
  return (
    <HostRouteBootstrapBoundary>
      <WorkspaceToolsScreen
        key={`${serverId}:${workspaceId}`}
        serverId={serverId}
        workspaceId={workspaceId}
        initialTool={parseWorkspaceTool(params.tool)}
      />
    </HostRouteBootstrapBoundary>
  );
}
