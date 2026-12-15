import { useHostOutdatedFor } from "@/features/host-presence/update-notices";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useRouter } from "expo-router";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { Button } from "@/components/ui/button";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { settingsStyles } from "@/styles/settings";
import { AgentControlSetting } from "../agent-remote-desktop/control-setting";

const nativeDesktopMessages = {
  checking: "Checking screen availability\u2026",
  connect: "Connect to this computer to check its screen.",
  failed: "Could not check this screen. Open Remote Desktop to try again.",
  busy: "Another connection is viewing this screen. Try again when they finish.",
  ready: "Ready. View and control this computer's screen.",
  permission:
    "Screen Recording permission is needed. Allow Amble in this Mac's System Settings > Privacy & Security.",
  disconnected:
    "Screen sharing is disconnected on this computer. Reconnect Amble here, then try again.",
  noScreens: "No screen is available to share. Connect a display to this computer, then try again.",
  unsupported: "Screen sharing is unavailable on this computer's operating system.",
  denied:
    "This connection cannot view this screen. Ask someone with Full Access for desktop access.",
  offline: "This computer is offline.",
  unavailable: "This screen is unavailable. Open Remote Desktop to see what needs attention.",
} as const;
type NativeDesktopStatus = keyof typeof nativeDesktopMessages;
function nativeDesktopStatus(availability: StreamDesktopAvailability): NativeDesktopStatus {
  if (availability.available && availability.protocol === "native")
    return availability.busy ? "busy" : "ready";
  if (availability.virtualDisplay?.reason === "permission-required") return "permission";
  if (availability.nativeHostState === "disconnected") return "disconnected";
  if (availability.nativeHostState === "no-screens") return "noScreens";
  if (availability.reason === "platform-unsupported") return "unsupported";
  if (availability.reason === "access-denied") return "denied";
  if (availability.reason === "host-offline") return "offline";
  return "unavailable";
}

export function DesktopSettings({
  serverId,
  showSummary = false,
  children,
}: {
  serverId: string;
  showSummary?: boolean;
  children?: ReactNode;
}) {
  return (
    <DesktopSettingsForHost key={serverId} serverId={serverId} showSummary={showSummary}>
      {children}
    </DesktopSettingsForHost>
  );
}
function DesktopSettingsForHost({
  serverId,
  showSummary = false,
  children,
}: {
  serverId: string;
  showSummary?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "streamWholeDesktop");
  const outdated = useHostOutdatedFor(serverId, "streamWholeDesktop");
  const [nativeStatus, setNativeStatus] = useState<NativeDesktopStatus>("checking");
  // Only Virtual Screens can be controlled, so there is nothing to switch without one.
  const controlSupported = useHostFeature(serverId, "agentDesktopControl");
  const [hasVirtualScreen, setHasVirtualScreen] = useState(false);
  useEffect(() => {
    if (!client || !connected || !supported) {
      setNativeStatus("connect");
      return;
    }
    let disposed = false;
    setNativeStatus("checking");
    void client.getDesktopStatus().then(
      ({ availability }) => {
        if (disposed) return undefined;
        setNativeStatus(nativeDesktopStatus(availability));
        setHasVirtualScreen(
          availability.screens?.some((screen) => screen.kind === "virtual") === true,
        );
        return undefined;
      },
      () => {
        if (!disposed) setNativeStatus("failed");
      },
    );
    return () => {
      disposed = true;
    };
  }, [client, connected, supported]);
  const openDesktop = useCallback(
    () => router.push({ pathname: "/remote-desktop", params: { serverId } }),
    [router, serverId],
  );
  return (
    <View style={settingsStyles.section} testID="remote-desktop-task-section">
      {showSummary ? (
        <View style={taskStyles.summary} testID="remote-desktop-summary">
          <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
            {t(
              connected
                ? "settings.host.remoteDesktop.liveStatus.connected"
                : "settings.host.remoteDesktop.liveStatus.offline",
            )}
            {" \u00b7 "}
            {t(
              `settings.host.remoteDesktop.liveStatus.${supported ? nativeStatus : "unsupported"}`,
            )}
          </Text>
        </View>
      ) : null}
      <View style={settingsStyles.card} testID="remote-desktop-task-card">
        <View style={settingsStyles.row}>
          <View style={taskStyles.heading}>
            <Text style={settingsStyles.rowTitle}>Remote Desktop</Text>
            <SettingsInfoTip
              title="Remote Desktop"
              testID="remote-desktop-task-info"
              info={
                "Amble captures this computer's screen directly on Windows and macOS. No extra server, Docker, or host account password is needed. Choose who can view and, separately, who can control this screen. Control also requires viewing permission. Full Access includes verified connections to the same account. Viewers can only use explicitly shared apps and never get screen control."
              }
            />
          </View>
        </View>
        <View style={[settingsStyles.row, settingsStyles.rowBorder, taskStyles.readiness]}>
          <Text
            style={[settingsStyles.rowHint, taskStyles.readinessText]}
            accessibilityLiveRegion="polite"
          >
            {outdated
              ? "This computer uses an older version. Update it to open Remote Desktop."
              : nativeDesktopMessages[nativeStatus]}
          </Text>
          <Button
            size="sm"
            variant="default"
            onPress={openDesktop}
            disabled={!supported}
            testID="remote-desktop-open"
          >
            Open Remote Desktop
          </Button>
        </View>
        {controlSupported && hasVirtualScreen ? <AgentControlSetting serverId={serverId} /> : null}
        {children}
      </View>
    </View>
  );
}

const taskStyles = StyleSheet.create((theme) => ({
  summary: {
    marginBottom: theme.spacing[4],
    marginLeft: theme.spacing[1],
  },
  heading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  readiness: { flexWrap: "wrap", gap: theme.spacing[3] },
  readinessText: { flexGrow: 1, flexShrink: 1, flexBasis: 210, minWidth: 0, marginTop: 0 },
}));
