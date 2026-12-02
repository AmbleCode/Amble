import { useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { ComparisonScreen } from "@/features/agent-session/compare-implementations";

export default function CompareImplementationsRoute() {
  const params = useLocalSearchParams<{ serverId?: string; workspaceId?: string }>();
  const bounded = (value: unknown) =>
    typeof value === "string" && value.length <= 256 ? value : "";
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
