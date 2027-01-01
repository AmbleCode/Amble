// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import UserPlus from "lucide-react-native/icons/user-plus";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsDetailRow, SettingsSection } from "@/components/settings";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { RelaySetupRow } from "@/features/account-billing/onboarding-plan-gate";
import {
  OwnVpnRow,
  useConnectMethodRows,
  useOwnVpnAvailable,
} from "@/features/pairing/connect-methods";
import { ConnectionSettingsPanel } from "@/features/pairing/pair-device";
import { ICON_SIZE } from "@/styles/theme";
import { PairDeviceModal } from "./pair-device-modal";
import { CONNECTIVITY_DOCS_URL } from "./pair-device-section";
import { RelaySwitchRow } from "./relay-switch-row";

const ThemedUserPlus = withUnistyles(UserPlus);
const ADD_DEVICE_ICON = <ThemedUserPlus size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;

export interface WaysToConnectProps {
  serverId: string;
  /** When provided, tapping Relay delegates to the caller (e.g., to advance inside an existing sheet) instead of opening a stacked modal. */
  onOpenRelay?: () => void;
  /** The same for the VPN controls. */
  onOpenVpn?: () => void;
  /** Offered where the computer's access section is on screen to open its Add a device sheet. */
  onAddDevice?: () => void;
}

/**
 * The ways to connect: Relay, which pairs through a sheet, Amble's Add connection methods, and,
 * on the desktop app's own computer, the paired VPN route in its local network controls.
 * There is no Tailscale switch: it opens a raw TCP listener, which Amble does not allow.
 */
export function WaysToConnect({
  serverId,
  onOpenRelay,
  onOpenVpn,
  onAddDevice,
}: WaysToConnectProps) {
  const { t } = useTranslation();
  const [pairing, setPairing] = useState(false);
  const openPairing = useCallback(() => {
    if (onOpenRelay) {
      onOpenRelay();
      return;
    }
    setPairing(true);
  }, [onOpenRelay]);
  const closePairing = useCallback(() => setPairing(false), []);
  const vpnAvailable = useOwnVpnAvailable(serverId);
  const methodRows = useConnectMethodRows({ withVpnAddress: !vpnAvailable });
  const [vpnOpen, setVpnOpen] = useState(false);
  const openVpn = useCallback(() => {
    if (onOpenVpn) {
      onOpenVpn();
      return;
    }
    setVpnOpen(true);
  }, [onOpenVpn]);
  const closeVpn = useCallback(() => setVpnOpen(false), []);
  const vpnHeader = useMemo<SheetHeader>(() => ({ title: t("phoneAudit.connect.ownVpn") }), [t]);
  const docsLink = useMemo(
    () => ({
      href: CONNECTIVITY_DOCS_URL,
      label: t("devices.docs"),
      accessibilityLabel: t("devices.docsAccessibility"),
    }),
    [t],
  );

  return (
    <SettingsSection title={t("devices.waysToConnect")} link={docsLink}>
      {onAddDevice ? (
        <SettingsCard>
          <SettingsDetailRow
            leading={ADD_DEVICE_ICON}
            label={t("devices.addDevice.title", { defaultValue: "Add a device" })}
            hint={t("devices.addDevice.hint", {
              defaultValue: "Choose Full Access or shared apps only, then send an invitation.",
            })}
            onPress={onAddDevice}
            testID="pair-device-add"
          />
        </SettingsCard>
      ) : null}
      <Text style={styles.group}>{t("deviceList.connect.local")}</Text>
      <SettingsCard>{methodRows.local}</SettingsCard>
      <Text style={styles.group}>{t("deviceList.connect.remote")}</Text>
      <SettingsCard>
        {/* Amble: the relay is part of a paid plan, so the row states that. */}
        <RelaySetupRow serverId={serverId} onPress={openPairing} testID="devices-relay" />
        <RelaySwitchRow serverId={serverId} />
        {methodRows.remote}
        {vpnAvailable ? <OwnVpnRow onPress={openVpn} /> : null}
      </SettingsCard>
      {vpnOpen ? (
        <AdaptiveModalSheet
          header={vpnHeader}
          visible
          onClose={closeVpn}
          testID="devices-own-vpn-sheet"
        >
          <ConnectionSettingsPanel />
        </AdaptiveModalSheet>
      ) : null}
      {onOpenRelay ? null : (
        <PairDeviceModal
          serverId={serverId}
          visible={pairing}
          onClose={closePairing}
          testID="devices-relay-pairing"
        />
      )}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[3],
    marginBottom: theme.spacing[2],
  },
}));
