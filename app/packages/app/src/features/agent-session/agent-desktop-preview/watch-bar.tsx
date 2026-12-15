import { useEffect } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ComputerControlPill } from "@/features/safety/computer-use";
import { useDesktopWatching, type DesktopWatch } from "./watch";

/** Above a Remote Desktop opened from a chat: back to it, and the agent's own Stop. */
export function AgentDesktopWatchBar({
  serverId,
  watch,
  takeControlFailed,
}: {
  serverId: string;
  watch: DesktopWatch;
  takeControlFailed: boolean;
}) {
  const { t } = useTranslation();
  useEffect(() => useDesktopWatching.getState().begin(), []);
  return (
    <View style={styles.bar} testID="agent-desktop-watch-bar">
      <Button size="sm" variant="ghost" onPress={watch.onBack}>
        {t("agentDesktopPreview.back")}
      </Button>
      <ComputerControlPill serverId={serverId} agentId={watch.agentId} />
      <Text
        style={[styles.note, takeControlFailed && styles.failed]}
        accessibilityLiveRegion="polite"
      >
        {t(takeControlFailed ? "agentDesktopPreview.stopFailed" : "agentDesktopPreview.takeHint")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  note: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  failed: { color: theme.colors.destructive },
}));
