import { useCallback, useRef, useState } from "react";
import { View, Text } from "react-native";
import { Button } from "@/components/ui/button";
import type { ClientPreviewBridge } from "./contracts";
import { connectSimulatorBridge } from "./simulator-bridge";
import { SimulatorView, type SimulatorViewControls } from "./simulator-view";
import { AppViewerMenu } from "./app-viewer-menu";
import { StyleSheet } from "react-native-unistyles";
import { useCachedAppIcons } from "./app-icon-cache";
import { IdlePreview } from "@/features/preview-lifecycle/preview-idle";
import type { PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";
const containerStyle = { flex: 1, minHeight: 0 };

export function SharedSimulator({
  bridge,
  connectionId,
  title,
  onClose,
}: {
  bridge: ClientPreviewBridge;
  connectionId: string;
  title: string;
  onClose(): void;
}) {
  const icon = useCachedAppIcons()[connectionId];
  const owner = useRef(connectionId);
  owner.current = connectionId;
  const [route, setRoute] = useState<{
    owner: string;
    value?: "local" | "relay";
    idleSettings?: PreviewIdleSettings;
  } | null>(null);
  const policyChanged = useCallback(
    (idleSettings: PreviewIdleSettings) => {
      if (owner.current !== connectionId) return;
      setRoute((current) =>
        current?.owner !== connectionId ||
        (current.idleSettings?.localMinutes === idleSettings.localMinutes &&
          current.idleSettings?.relayMinutes === idleSettings.relayMinutes)
          ? current
          : { ...current, idleSettings },
      );
    },
    [connectionId],
  );
  const connect = useCallback(
    async (signal: AbortSignal) => {
      const channel = await connectSimulatorBridge(bridge, connectionId, signal);
      if (!signal.aborted && owner.current === connectionId)
        setRoute({
          owner: connectionId,
          value: channel.inactivityRoute,
          idleSettings: channel.idleSettings,
        });
      return channel;
    },
    [bridge, connectionId],
  );
  const toolbar = useCallback(
    (controls: SimulatorViewControls) => (
      <>
        <AppViewerMenu
          connectionId={connectionId}
          icon={icon}
          title={title}
          onBack={onClose}
          {...(controls.canControl
            ? { keyboard: controls.toggleKeyboard, rotate: controls.rotate }
            : {})}
          {...(!controls.connected ? { navigation: { reload: controls.retry } } : {})}
        />
        {!controls.connected ? (
          <Text accessibilityLiveRegion="polite" style={styles.notice}>
            {controls.status === "connecting" || controls.status === "reconnecting"
              ? "Connecting to the app…"
              : "The app connection ended. Open App menu to try again."}
          </Text>
        ) : null}
      </>
    ),
    [title, onClose, icon, connectionId],
  );
  return (
    <IdlePreview
      inactivityRoute={route?.owner === connectionId ? route.value : undefined}
      idleSettings={route?.owner === connectionId ? route.idleSettings : undefined}
      identity={connectionId}
      onIdle={onClose}
    >
      <View style={containerStyle}>
        {bridge.simulatorOpen &&
        bridge.simulatorCapture &&
        bridge.simulatorInput &&
        bridge.simulatorClose ? (
          <SimulatorView
            key={connectionId}
            connect={connect}
            title={title}
            presentation="fullscreen"
            renderToolbar={toolbar}
            onIdleSettingsChange={policyChanged}
          />
        ) : (
          <>
            <Text style={styles.text}>Update Amble to open this shared app.</Text>
            <Button variant="outline" onPress={onClose}>
              Back to your apps
            </Button>
          </>
        )}
      </View>
    </IdlePreview>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  notice: {
    position: "absolute",
    top: 64,
    left: theme.spacing[4],
    right: theme.spacing[4],
    zIndex: 1,
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
}));
