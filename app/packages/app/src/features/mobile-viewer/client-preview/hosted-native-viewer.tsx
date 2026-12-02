import { useCallback } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SimulatorView } from "./simulator-view";
import type { AppStreamClient } from "./browser-channel";

/** Full app surface; native authority remains in the saved connection owner. */
export function HostedSharedNativeViewer({
  client,
  connectionId,
  title,
  onBack,
}: {
  client: AppStreamClient;
  connectionId: string;
  title: string;
  onBack(): void;
}) {
  const connect = useCallback(
    (signal: AbortSignal) => client.openNative(connectionId, signal),
    [client, connectionId],
  );
  return (
    <View style={styles.surface} testID="hosted-native-app">
      <View style={styles.navigation}>
        <Button variant="ghost" onPress={onBack} accessibilityLabel="Back to your apps">
          Back to your apps
        </Button>
      </View>
      <SimulatorView key={connectionId} connect={connect} title={title} presentation="fullscreen" />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  surface: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface1 },
  navigation: { padding: theme.spacing[3], alignItems: "flex-start" },
}));
