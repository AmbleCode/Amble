// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// COMPAT(sessionsRoute): History was removed in 0.2.9; remove after 2027-06-27 once stored links are retired.
import { Redirect } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";

export default function LegacySessionsRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <Redirect href="/" />
    </HostRouteBootstrapBoundary>
  );
}
