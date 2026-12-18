import { Redirect, useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { MANAGER_ENABLED } from "@/features/manager-suite/manager/availability";
import { ManagerContextScreen } from "@/features/manager-suite/manager/project/index";
import { buildHostRootRoute } from "@/utils/host-routes";

export default function ManagerContextRoute() {
  const params = useLocalSearchParams<{ serverId: string; managerContext?: string }>();
  const serverId = typeof params.serverId === "string" ? params.serverId : "";
  const requestedContextId =
    typeof params.managerContext === "string" && params.managerContext.length <= 256
      ? params.managerContext
      : "";
  if (!MANAGER_ENABLED) return <Redirect href={buildHostRootRoute(serverId)} />;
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
