// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { DotsScreen } from "@/features/agent-session/bots";

export default function DotsRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <DotsScreen />
    </HostRouteBootstrapBoundary>
  );
}
