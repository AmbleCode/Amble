// Modified by The Amble Authors. See app/MODIFICATIONS.md.
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { DotsScreen } from "@/features/agent-session/bots";

export default function DotsRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <DotsScreen />
    </HostRouteBootstrapBoundary>
  );
}
