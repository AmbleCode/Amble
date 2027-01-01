import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { OwnPhonePairing } from "./own-phone";
import { WindowsNetworkNotice } from "./windows-network-notice";

interface OwnerConnectProps {
  serverId: string;
  /** Another computer's access, managed from here: its local QR is shown on that computer. */
  remoteManaged: boolean;
  onPaired: () => Promise<void>;
  children: ReactNode;
}

/**
 * Full Access in two groups. Local works on the same network and needs no plan; Remote is the
 * relay link (`children`) or the person's own VPN. The local QR is made only on a click, and only
 * on the computer itself.
 */
export function OwnerConnectChoices({
  open,
  addMode,
  ...props
}: OwnerConnectProps & { open: boolean; addMode: string | null }) {
  // Unmounted with the sheet, so a code is never left polling and the QR starts hidden again.
  if (!open || addMode !== "owner") return null;
  return <Choices {...props} />;
}

function Choices({ serverId, remoteManaged, onPaired, children }: OwnerConnectProps) {
  const { t } = useTranslation();
  const localId = useLocalDaemonServerId();
  const canShowQr =
    !remoteManaged && localId === serverId && !!getDesktopHost()?.remoteOwner?.prepareNearby;
  const [showQr, setShowQr] = useState(false);
  const reveal = useCallback(() => setShowQr(true), []);
  return (
    <>
      <View style={styles.group} testID="pair-device-local">
        <Text style={styles.heading}>{t("deviceList.connect.local")}</Text>
        {canShowQr && !showQr ? (
          <Button variant="outline" onPress={reveal} testID="pair-device-show-local-qr">
            {t("deviceList.connect.showLocalQr")}
          </Button>
        ) : null}
        {canShowQr ? (
          <>
            <Text style={styles.hint}>{t("deviceList.connect.fullAccess")}</Text>
            <Text style={styles.hint}>{t("deviceList.connect.olderApps")}</Text>
          </>
        ) : null}
        {canShowQr && showQr ? <OwnPhonePairing serverId={serverId} onPaired={onPaired} /> : null}
        <Text style={styles.hint}>{t("deviceList.connect.nearbyHint")}</Text>
        <Text style={styles.hint}>{t("deviceList.connect.directHint")}</Text>
        {canShowQr ? <WindowsNetworkNotice /> : null}
      </View>
      <View style={styles.group} testID="pair-device-remote">
        <Text style={styles.heading}>{t("deviceList.connect.remote")}</Text>
        <Text style={styles.hint}>{t("deviceList.connect.relayTitle")}</Text>
        {children}
        <Text style={styles.hint}>{t("deviceList.connect.vpnHint")}</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { gap: theme.spacing[3] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
