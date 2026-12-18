import { Redirect, useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { ComparisonScreen } from "@/features/agent-session/compare-implementations";
import { COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED } from "@/features/agent-session/compare-implementations/availability";
import { buildHostRootRoute, buildHostWorkspaceRoute } from "@/utils/host-routes";

export default function CompareImplementationsRoute() {
  const params = useLocalSearchParams<{ serverId?: string; workspaceId?: string }>();
  const bounded = (value: unknown) =>
    typeof value === "string" && value.length <= 256 ? value : "";
  if (!COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED) {
    const serverId = bounded(params.serverId);
    const workspaceId = bounded(params.workspaceId);
    return (
      <Redirect
        href={
          workspaceId
            ? buildHostWorkspaceRoute(serverId, workspaceId)
            : buildHostRootRoute(serverId)
        }
      />
    );
  }
  return (
    <HostRouteBootstrapBoundary>
      <ComparisonScreen
        key={`${bounded(params.serverId)}:${bounded(params.workspaceId)}`}
        serverId={bounded(params.serverId)}
        workspaceId={bounded(params.workspaceId)}
      />
    </HostRouteBootstrapBoundary>
  );
}
