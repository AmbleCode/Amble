import { useCallback } from "react";
import { router } from "expo-router";
import { HostWakeCard } from "@/features/host-presence/host-wake";
import { usePairDeviceAccessAvailable } from "@/features/pairing/pair-device";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { requestSettingsReveal } from "./settings-reveal";

/** The Wake card for a computer's page: its name, connection state and local permission link. */
export function HostWakeSection({ host }: { host: HostProfile }) {
  const isConnected = useHostRuntimeIsConnected(host.serverId);
  const isLocalDaemon = useIsLocalDaemon(host.serverId);
  const pairingAvailable = usePairDeviceAccessAvailable();
  const manageWake = useCallback(() => {
    requestSettingsReveal({
      kind: "host-section",
      serverId: host.serverId,
      section: "permissions",
      anchor: "host-options-settings",
    });
    router.push(buildSettingsHostSectionRoute(host.serverId, "permissions"));
  }, [host.serverId]);
  return (
    <HostWakeCard
      serverId={host.serverId}
      hostLabel={hostDisplayName(host)}
      isConnected={isConnected}
      onManagePermissions={
        isLocalDaemon && pairingAvailable && isConnected ? manageWake : undefined
      }
    />
  );
}
