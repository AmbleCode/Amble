import { useCallback } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Monitor from "lucide-react-native/icons/monitor";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import type { NearbyHost } from "./host-discovery-base";

const ThemedMonitor = withUnistyles(Monitor);
const iconColor = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});
const rowStyle = ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
  styles.row,
  (hovered || pressed) && styles.highlight,
];

/** Discovery metadata is a display hint, never proof of identity or access. */
export function NearbyHostRow({
  host,
  onSelect,
}: {
  host: NearbyHost;
  onSelect: (host: NearbyHost) => void;
}) {
  const select = useCallback(() => onSelect(host), [host, onSelect]);
  const Icon = resolveHostPlatformIcon(host.platform, ThemedMonitor);
  const address = host.baseUrl.replace(/^https?:\/\//, "");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Use ${host.name}`}
      onPress={select}
      style={rowStyle}
    >
      <View testID={`nearby-host-icon-${host.platform ?? "unknown"}`}>
        <Icon size={22} uniProps={iconColor} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.name}>{host.name}</Text>
        <Text style={styles.address}>{address}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    padding: theme.spacing[3],
    gap: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  highlight: { backgroundColor: theme.colors.interactionHighlight },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  address: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
