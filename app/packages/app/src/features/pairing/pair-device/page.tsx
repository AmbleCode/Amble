import { Text, View } from "react-native";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { PairDeviceAccessSection, LocalPairDeviceAccessSection } from "./section";
import { PairDeviceServicesProvider } from "./services";
const hiddenPageStyle = { display: "none" as const };
import { RemotePairDeviceAccessSection } from "./remote-management";
import { useRemotePairedDevices } from "./use-remote-paired-devices";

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
  const { connected, allowed, supported, services, accountGeneration } =
    useRemotePairedDevices(serverId);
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
