import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

export type StatusDotTone = "online" | "warning" | "error" | "offline";

/** The leading dot of a device row. Without a tone the slot stays empty, so titles line up. */
export function StatusDot({ tone }: { tone?: StatusDotTone }) {
  return (
    <View style={styles.dotSlot}>
      {tone ? (
        <View
          style={[
            styles.dot,
            tone === "online" && styles.dotOnline,
            tone === "warning" && styles.dotWarning,
            tone === "error" && styles.dotError,
            tone === "offline" && styles.dotOffline,
          ]}
        />
      ) : null}
    </View>
  );
}

/** Ready-made dots, for rows that take the leading element as a prop. */
export const STATUS_DOTS: Record<StatusDotTone, React.ReactNode> = {
  online: <StatusDot tone="online" />,
  warning: <StatusDot tone="warning" />,
  error: <StatusDot tone="error" />,
  offline: <StatusDot tone="offline" />,
};

export const EMPTY_STATUS_DOT = <StatusDot />;

const styles = StyleSheet.create((theme) => ({
  dotSlot: {
    width: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: theme.borderRadius.full,
  },
  dotOnline: {
    backgroundColor: theme.colors.statusDotSuccess,
  },
  dotWarning: {
    backgroundColor: theme.colors.statusDotWarning,
  },
  dotError: {
    backgroundColor: theme.colors.statusDotDanger,
  },
  dotOffline: {
    backgroundColor: theme.colors.foregroundExtraMuted,
  },
}));
