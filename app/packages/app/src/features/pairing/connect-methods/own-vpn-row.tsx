import Waypoints from "lucide-react-native/icons/waypoints";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { SettingsDetailRow } from "@/components/settings";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { getDesktopHost } from "@/desktop/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { ICON_SIZE } from "@/styles/theme";

const ThemedWaypoints = withUnistyles(Waypoints);
const VPN_ICON = <ThemedWaypoints size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;

/**
 * Whether the paired VPN controls can be shown for this computer: they belong to the desktop
 * app's own computer, and need its local network and overlay bridges. The host still authorizes
 * every change.
 */
export function useOwnVpnAvailable(serverId: string): boolean {
  const isLocalDaemon = useIsLocalDaemon(serverId);
  const bridge = getDesktopHost()?.remoteOwner;
  return isLocalDaemon && Boolean(bridge?.lanState && bridge.saveLan && bridge.saveOverlay);
}

/** Opens the existing paired VPN ("overlay reconnect") controls. It changes nothing itself. */
export function OwnVpnRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <SettingsDetailRow
      leading={VPN_ICON}
      label={t("phoneAudit.connect.ownVpn")}
      hint={t("phoneAudit.connect.ownVpnHint")}
      onPress={onPress}
      testID="devices-own-vpn"
    />
  );
}
