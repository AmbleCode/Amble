import type { ReactElement } from "react";
import Waypoints from "lucide-react-native/icons/waypoints";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { SettingsDetailRow } from "@/components/settings";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { ICON_SIZE } from "@/styles/theme";
import { useRelayNeedsPaidPlan } from "./hook";

const ThemedWaypoints = withUnistyles(Waypoints);
const RELAY_ICON = <ThemedWaypoints size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />;

/**
 * The first-time setup's Relay row. On a Free computer the relay is refused by the server, so the
 * row is disabled and says why instead of leading to a pairing code that cannot connect.
 */
export function RelaySetupRow({
  serverId,
  onPress,
  recommendedBadge,
  testID,
}: {
  serverId: string;
  onPress: () => void;
  recommendedBadge?: ReactElement;
  testID: string;
}) {
  const { t } = useTranslation();
  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  return (
    <SettingsDetailRow
      leading={RELAY_ICON}
      label={t("devices.relay.title")}
      labelAccessory={needsPaidPlan ? undefined : recommendedBadge}
      hint={
        needsPaidPlan
          ? t("devices.relayPaidHint", {
              defaultValue:
                "Premium and above. Free connects over your local network or Tailscale.",
            })
          : t("devices.relay.hint")
      }
      onPress={onPress}
      disabled={needsPaidPlan}
      testID={testID}
    />
  );
}
