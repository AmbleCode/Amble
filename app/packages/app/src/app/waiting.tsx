import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { WaitingScreen } from "@/features/queueing/send-later";

export default function WaitingRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <WaitingScreen />
    </HostRouteBootstrapBoundary>
  );
}
