// Modified by The Amble Authors. See app/MODIFICATIONS.md.
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { ArtifactsScreen } from "@/features/agent-session/artifacts-library";

export default function ArtifactsRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <ArtifactsScreen />
    </HostRouteBootstrapBoundary>
  );
}
