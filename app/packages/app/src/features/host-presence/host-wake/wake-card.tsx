import { isHostWakeEnabled } from "./build-policy";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, useWindowDimensions } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SettingsBlock } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import { useHostWakeAction } from "./use-host-wake";
import { HOST_WAKE_NO_RESPONSE_MESSAGE } from "./trigger";
import { useHostFeature } from "@/runtime/host-features";
import { WakeSetup } from "./wake-setup";

function wakeMessage(input: {
  status: ReturnType<typeof useHostWakeAction>["status"];
  idle: string;
}): string {
  if (input.status.status === "waking") return "Sending wake request…";
  if (input.status.status === "sent") return "Wake request sent. Try connecting in a moment.";
  if (input.status.status === "no-response") return HOST_WAKE_NO_RESPONSE_MESSAGE;
  if (input.status.status === "denied") return input.status.message;
  return input.idle;
}

export interface HostWakeCardProps {
  serverId: string;
  hostLabel: string;
  isConnected: boolean;
  /** Supplied only by the local host settings owner; never grants remote authority. */
  onManagePermissions?: () => void;
}

/**
 * Offline wake action. This reads only the cached sign-in snapshot and the last
 * synced grant, so it sends the magic packet while the host is asleep; the
 * grant comes from the host owner's wake rule (or a legacy device opt-in).
 */
export function HostWakeCard(props: HostWakeCardProps) {
  const accessLevels = useHostFeature(props.serverId, "hostWakePolicy");
  // Modern setup lives beside the other Overview controls. Older hosts retain
  // their reachable per-device setup until the compatibility window ends.
  return isHostWakeEnabled() && !(props.isConnected && accessLevels) ? (
    <EnabledHostWakeCard key={props.serverId} {...props} legacy={!accessLevels} />
  ) : null;
}

function EnabledHostWakeCard({
  serverId,
  hostLabel,
  isConnected,
  onManagePermissions,
  legacy,
}: HostWakeCardProps & { legacy: boolean }) {
  const { t } = useTranslation();
  const compact = useWindowDimensions().width < 600;
  const { status, wake } = useHostWakeAction(serverId, isConnected);
  const message = wakeMessage({ status, idle: t("settings.host.wake.description") });
  const handleWake = useCallback(() => void wake(), [wake]);
  return (
    <SettingsBlock>
      <View style={[settingsStyles.card, styles.card]} testID="host-page-wake-card">
        <View style={[styles.row, compact && styles.rowCompact]}>
          <View style={[styles.rowContent, compact && styles.rowContentCompact]}>
            <Text style={settingsStyles.rowTitle}>{t("settings.host.wake.title")}</Text>
            <Text style={settingsStyles.rowHint}>
              {isConnected
                ? t("settings.host.wake.setupRequired", { computer: hostLabel })
                : message}
            </Text>
          </View>
          {!isConnected ? (
            <Button
              variant="outline"
              size="sm"
              disabled={status.status === "waking"}
              onPress={handleWake}
              accessibilityLabel={`Wake ${hostLabel}`}
              testID="host-wake-action"
            >
              Wake
            </Button>
          ) : null}
        </View>
        {/* On modern hosts the permissions row owns Wake setup, even while offline. */}
        {legacy ? <WakeSetup legacy /> : null}
        {isConnected && onManagePermissions ? (
          <Button
            variant="outline"
            size="sm"
            onPress={onManagePermissions}
            testID="host-wake-settings"
          >
            Manage wake permissions
          </Button>
        ) : null}
      </View>
    </SettingsBlock>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
  row: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[3] },
  rowCompact: { flexDirection: "column" },
  rowContent: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  // In the stacked layout `flex: 0` alone gives a zero basis on web, and the button covers the text.
  rowContentCompact: { flex: 0, flexBasis: "auto" },
}));
