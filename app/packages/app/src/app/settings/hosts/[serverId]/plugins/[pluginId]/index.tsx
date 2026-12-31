// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo } from "react";

import { useLocalSearchParams } from "expo-router";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { GenerativeUiRouteRedirect } from "@/features/agent-session/generative-ui-cards/route-redirect";
import { GENERATIVE_UI_PLUGIN_ID } from "@/plugins/built-in-features";
import { LazySettingsScreen } from "@/screens/lazy-settings-screen";

/** An installed plugin's page. A settings tab chosen on it arrives as `screenId`. */
export default function PluginPageRoute() {
  const { serverId, pluginId, screenId } = useLocalSearchParams<{
    serverId: string;
    pluginId: string;
    screenId?: string;
  }>();
  const view = useMemo(
    () => ({ kind: "plugin" as const, serverId, pluginId, screenId }),
    [serverId, pluginId, screenId],
  );
  if (pluginId === GENERATIVE_UI_PLUGIN_ID) {
    return <GenerativeUiRouteRedirect serverId={serverId} />;
  }
  return (
    <HostRouteBootstrapBoundary>
      <LazySettingsScreen view={view} />
    </HostRouteBootstrapBoundary>
  );
}
