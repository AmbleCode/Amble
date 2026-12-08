import { useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import {
  WorkspaceToolsScreen,
  parseWorkspaceTool,
} from "@/features/workspaces/workspace-management";

export default function WorkspaceToolsRoute() {
  const params = useLocalSearchParams<{ serverId?: string; workspaceId?: string; tool?: string }>();
  const boundedId = (value: unknown) =>
    typeof value === "string" && value.length <= 256 ? value : "";
  const serverId = boundedId(params.serverId);
  const workspaceId = boundedId(params.workspaceId);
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
