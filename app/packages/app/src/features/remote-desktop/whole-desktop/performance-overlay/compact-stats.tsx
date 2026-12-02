import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { StreamQualityMetrics } from "@/features/remote-desktop/remote-app";
import { compactDesktopPerformanceText } from "./model";

/** Presentation only: the viewer owns visibility and the existing stats subscription. */
export function CompactDesktopPerformance({ metrics }: { metrics: StreamQualityMetrics | null }) {
  return (
    <Text style={styles.text} testID="desktop-compact-performance">
      {compactDesktopPerformanceText(metrics)}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
    flexShrink: 1,
  },
}));
