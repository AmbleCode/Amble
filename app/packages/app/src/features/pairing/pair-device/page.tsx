import { useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { PairDeviceAccessSection, LocalPairDeviceAccessSection } from "./section";
import { PairDeviceServicesProvider } from "./services";
import { createRemotePairDeviceServices } from "./remote-services";
const hiddenPageStyle = { display: "none" as const };
import { RemotePairDeviceAccessSection } from "./remote-management";
import {
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account/session/index";

/** Preserve the original page; each feature adapter retains its host authority. */
export function PairedDevicesPage({ serverId }: { serverId: string }) {
  const local = useLocalDaemonServerIdState();
  if (local.status === "loading") {
    return <Text style={settingsStyles.rowHint}>Loading paired devices…</Text>;
  }
  if (local.status === "error") {
    return (
      <Text accessibilityRole="alert" style={settingsStyles.rowError}>
        This device&apos;s built-in host could not be identified. Reopen Settings to try again.
        (PAIR_DEVICE_HOST_UNAVAILABLE)
      </Text>
    );
  }
  if (local.serverId === serverId) {
    return (
      <View style={settingsStyles.section}>
        <PairDeviceAccessSection serverId={serverId} />
      </View>
    );
  }
  return (
    <View style={settingsStyles.section}>
      <RemotePairedDevicesPage key={serverId} serverId={serverId} />
    </View>
  );
}

function RemotePairedDevicesPage({ serverId }: { serverId: string }) {
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const allowed = useSessionStore((state) => {
    const permissions = state.sessions[serverId]?.serverInfo?.permissions;
    return permissions?.includes("access.manage") === true && permissions.includes("daemon.manage");
  });
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.pairedDeviceManagement === true,
  );
  const accountGeneration = useSyncExternalStore(
    subscribeAccountSession,
    getAccountSessionGeneration,
    getAccountSessionGeneration,
  );
  const services = useMemo(
    () => (client ? createRemotePairDeviceServices(serverId, client) : null),
    [client, serverId],
  );
  if (!connected && (!allowed || !supported || !services))
    return (
      <Text style={settingsStyles.rowHint}>
        This computer is offline. Reconnect to manage paired devices.
      </Text>
    );
  if (!allowed)
    return (
      <Text accessibilityRole="alert" style={settingsStyles.rowError}>
        Only a Full Access connection can manage paired devices and network settings.
        (OWNER_CREDENTIAL_DENIED)
      </Text>
    );
  if (!supported || !services)
    return (
      <View style={settingsStyles.section}>
        <Text style={settingsStyles.rowHint}>
          Update this computer for the full Paired Devices page and remote network settings.
        </Text>
        <RemotePairDeviceAccessSection serverId={serverId} />
      </View>
    );
  return (
    <PairDeviceServicesProvider services={services}>
      {!connected ? (
        <Text style={settingsStyles.rowHint}>
          This computer is offline. Reconnect and refresh before retrying a network change.
        </Text>
      ) : null}
      <PanelVisibilityProvider visible={visible && connected}>
        <View style={!connected ? hiddenPageStyle : undefined}>
          <LocalPairDeviceAccessSection
            key={`${serverId}:${accountGeneration}`}
            serverId={serverId}
          />
        </View>
      </PanelVisibilityProvider>
    </PairDeviceServicesProvider>
  );
}
