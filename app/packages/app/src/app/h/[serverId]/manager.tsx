import { Redirect, useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { MANAGER_ENABLED } from "@/features/manager-suite/manager/availability";
import { ManagerPage } from "@/features/manager-suite/manager/page/index";
import { WorkspaceScreen } from "@/screens/workspace/workspace-screen";
import { buildHostRootRoute } from "@/utils/host-routes";

function renderWorkspace(host: string, workspaceId: string) {
  return <WorkspaceScreen serverId={host} workspaceId={workspaceId} managerPresentation />;
}

export default function ManagerRoute() {
  const params = useLocalSearchParams<{ serverId: string; managerContext?: string }>();
  const serverId = typeof params.serverId === "string" ? params.serverId : "";
  let requestedContextId: string | undefined;
  if (params.managerContext !== undefined)
    requestedContextId =
      typeof params.managerContext === "string" && params.managerContext.length <= 256
        ? params.managerContext
        : "";
  if (!MANAGER_ENABLED) return <Redirect href={buildHostRootRoute(serverId)} />;
  return (
    <HostRouteBootstrapBoundary>
      <ManagerPage
        key={serverId}
        serverId={serverId}
        renderWorkspace={renderWorkspace}
        requestedContextId={requestedContextId}
      />
    </HostRouteBootstrapBoundary>
  );
}
