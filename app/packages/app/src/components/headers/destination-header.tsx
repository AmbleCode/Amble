import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";

/** Shared desktop heading for the four top-level work destinations. */
export function DestinationHeader({
  title,
  subtitle,
  actions,
  actionsAlignment = "end",
  padded = false,
  testID,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  actionsAlignment?: "start" | "end";
  padded?: boolean;
  testID?: string;
}) {
  const compact = useIsCompactFormFactor();
  if (compact) return null;
  return (
    <View style={[styles.header, padded && styles.padded]}>
      <View style={styles.copy}>
        <Text style={styles.title} testID={testID}>
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      {actions ? (
        <View style={[styles.actions, actionsAlignment === "start" && styles.actionsStart]}>
          {actions}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  // The header renders only in the wide layout, so it has no compact gutter.
  padded: {
    paddingHorizontal: theme.spacing[6],
    paddingTop: theme.spacing[4],
  },
  copy: { flex: 1, minWidth: 200, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["2xl"],
    fontWeight: theme.fontWeight.medium,
  },
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  actions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[3] },
  actionsStart: { alignSelf: "flex-start" },
}));
