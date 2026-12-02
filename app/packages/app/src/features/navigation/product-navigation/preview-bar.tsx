import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

import { MobileDevelopmentIndicator } from "@/features/app-development/app-preview";

export function MobilePreviewBar({
  serverId,
  workspaceId,
  onPreviewTerminalAvailable,
}: {
  serverId: string;
  workspaceId: string;
  onPreviewTerminalAvailable?(terminalId: string): void;
}) {
  return (
    <View style={styles.bar} testID="mobile-preview-bar">
      <MobileDevelopmentIndicator
        serverId={serverId}
        workspaceId={workspaceId}
        onPreviewTerminalAvailable={onPreviewTerminalAvailable}
      />
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  bar: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
