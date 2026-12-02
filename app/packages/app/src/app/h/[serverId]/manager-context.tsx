import { useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { ManagerContextScreen } from "@/features/manager-suite/manager/project/index";

export default function ManagerContextRoute() {
  const params = useLocalSearchParams<{ serverId: string; managerContext?: string }>();
  const serverId = typeof params.serverId === "string" ? params.serverId : "";
  const requestedContextId =
    typeof params.managerContext === "string" && params.managerContext.length <= 256
      ? params.managerContext
      : "";
  return (
    <HostRouteBootstrapBoundary>
      <ManagerContextScreen
        key={serverId}
        serverId={serverId}
        requestedContextId={requestedContextId}
      />
    </HostRouteBootstrapBoundary>
  );
}
