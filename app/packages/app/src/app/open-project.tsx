// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { OpenProjectScreen } from "@/screens/open-project-screen";
import { useAndroidLibraryExitConfirmation } from "@/features/navigation/product-navigation";

export default function OpenProjectRoute() {
  useAndroidLibraryExitConfirmation();
  return (
    <HostRouteBootstrapBoundary>
      <OpenProjectScreen />
    </HostRouteBootstrapBoundary>
  );
}
