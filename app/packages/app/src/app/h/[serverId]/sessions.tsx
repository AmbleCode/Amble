// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// COMPAT(sessionsRoute): History was removed in 0.2.9; remove after 2027-06-27 once stored links are retired.
import { Redirect } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { useHostRouteServerId } from "@/navigation/host-route-context";
import { buildHostRootRoute } from "@/utils/host-routes";

export default function LegacyHostSessionsRoute() {
  const serverId = useHostRouteServerId();
  return (
    <HostRouteBootstrapBoundary>
      <Redirect href={serverId ? buildHostRootRoute(serverId) : "/"} />
    </HostRouteBootstrapBoundary>
  );
}
