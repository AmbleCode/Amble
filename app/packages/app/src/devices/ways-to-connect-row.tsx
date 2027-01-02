// Paseo's "Ways to connect" row (Apache-2.0, github.com/getpaseo/paseo,
// packages/app/src/devices/ways-to-connect.tsx at d3589eb). Modified by Amble Contributors:
// grouped into Local and Remote, with Amble's local network and VPN controls in place of Paseo's
// Tailscale switch.
import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCollapsibleRow, SettingsDetailRow } from "@/components/settings";
import { useRelayNeedsPaidPlan } from "@/features/account-billing/onboarding-plan-gate";
import {
  HostNetwork,
  LocalNetworkRows,
  OverlayNetworkRows,
  RefreshNetworkButton,
  SelfHostedRemoteLink,
  type ConnectionSettingsModel,
  type HostNetworkScope,
} from "@/features/pairing/pair-device";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { openExternalUrl } from "@/utils/open-external-url";
import { CONNECTIVITY_DOCS_URL } from "./pair-device-section";
import { useLiveRelayStatus } from "./relay-row";
import { RelaySwitchRow } from "./relay-switch-row";

interface WaysToConnectRowProps {
  serverId: string;
  /** Null where this connection cannot reach the computer's network settings. */
  network: HostNetworkScope | null;
  relaySwitch: boolean;
}

/**
 * How other devices reach a computer, folded under one row that names the ways that are on.
 * Sits inside a `SettingsCard`. Opening it changes nothing.
 */
export function WaysToConnectRow({ serverId, network, relaySwitch }: WaysToConnectRowProps) {
  const render = useCallback(
    (model: ConnectionSettingsModel) => (
      <WaysRow
        serverId={serverId}
        model={model}
        online={network?.online === true}
        relaySwitch={relaySwitch}
      />
    ),
    [serverId, network?.online, relaySwitch],
  );
  if (!network) {
    return <WaysRow serverId={serverId} model={null} online={false} relaySwitch={relaySwitch} />;
  }
  return <HostNetwork scope={network}>{render}</HostNetwork>;
}

/** Whether Relay is on. Undefined until the host has said. */
function useRelayOn(serverId: string): boolean | undefined {
  const client = useHostRuntimeClient(serverId);
  // COMPAT(relayControls): added in v0.2.10, remove gate after 2027-06-30.
  const live = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.relayControls === true,
  );
  const { query } = useLiveRelayStatus(serverId, live ? client : null);
  const { config } = useDaemonConfig(serverId, ["relay"]);
  return live ? query.data?.enabled : config?.relay?.enabled;
}

/** The local network and VPN parts of the summary. Undefined until both listeners have answered. */
function openNetworkWays(
  model: ConnectionSettingsModel | null,
  localLabel: string,
): string[] | undefined {
  if (!model) return [];
  const listeners = [model.owner, model.preview].filter((item) => item.supported);
  if (listeners.some((item) => !item.state)) return undefined;
  const ways = listeners.some((item) => item.state?.active) ? [localLabel] : [];
  const overlay = model.owner.supported ? model.owner.state?.overlay : undefined;
  if (overlay?.active) {
    ways.push(overlay.interfaceName.toLowerCase().startsWith("tailscale") ? "Tailscale" : "VPN");
  }
  return ways;
}

/** Names the ways that are on, and never claims `Off` before every source has answered. */
function useWaysSummary(
  serverId: string,
  model: ConnectionSettingsModel | null,
  relaySwitch: boolean,
): string | undefined {
  const { t } = useTranslation();
  const relayOn = useRelayOn(serverId);
  // A Free computer is refused by the relay even when the setting is on.
  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  const network = openNetworkWays(model, t("deviceList.connect.local"));
  if (!network || (relaySwitch && relayOn === undefined)) return undefined;
  const relay = relaySwitch && relayOn && !needsPaidPlan ? [t("devices.relay.title")] : [];
  return [...relay, ...network].join(" · ") || t("deviceList.connect.waysOff");
}

function WaysRow({
  serverId,
  model,
  online,
  relaySwitch,
}: {
  serverId: string;
  model: ConnectionSettingsModel | null;
  online: boolean;
  relaySwitch: boolean;
}) {
  const { t } = useTranslation();
  const summary = useWaysSummary(serverId, online ? model : null, relaySwitch);
  const openDocs = useCallback(() => {
    void openExternalUrl(CONNECTIVITY_DOCS_URL).catch(console.error);
  }, []);
  const network =
    model && online && (model.owner.supported || model.preview.supported) ? model : null;
  return (
    <SettingsCollapsibleRow
      label={t("deviceList.connect.ways")}
      summary={summary}
      testID="devices-ways-to-connect"
    >
      {network ? (
        <View>
          <View style={styles.group}>
            <Text style={styles.groupLabel}>{t("deviceList.connect.local")}</Text>
            <RefreshNetworkButton model={network} />
          </View>
          <LocalNetworkRows model={network} />
        </View>
      ) : null}
      <View>
        <View style={styles.group}>
          <Text style={styles.groupLabel}>{t("deviceList.connect.remote")}</Text>
        </View>
        {relaySwitch ? <RelaySwitchRow serverId={serverId} /> : null}
        {network ? <OverlayNetworkRows model={network} /> : null}
        {network ? (
          <View style={styles.selfHosted}>
            <SelfHostedRemoteLink
              lead="Remote access without the relay:"
              testID="connection-settings-self-hosted-link"
            />
          </View>
        ) : null}
      </View>
      <SettingsDetailRow
        label={t("devices.docs")}
        accessibilityLabel={t("devices.docsAccessibility")}
        onPress={openDocs}
        external
      />
    </SettingsCollapsibleRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
  },
  groupLabel: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  selfHosted: { paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[3] },
}));
