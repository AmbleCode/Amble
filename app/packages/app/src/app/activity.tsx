// Modified by The Amble Authors. See app/MODIFICATIONS.md.
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { ActivityScreen } from "@/features/navigation/activity";

export default function ActivityRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <ActivityScreen />
    </HostRouteBootstrapBoundary>
  );
}
