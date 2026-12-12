import { MonitorSmartphone } from "lucide-react-native";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard } from "@/components/settings";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  AndroidMarkIcon,
  AppleMarkIcon,
  LinuxMarkIcon,
  WindowsMarkIcon,
} from "@/components/icons/platform-mark-icons";
import { entryKey, type PairedEntry } from "./batch-access";
import { devicePlatformFromLabel } from "./device-platform";
import { toggleSummary } from "./device-toggles";

const DEVICE_ICONS = {
  android: AndroidMarkIcon,
  apple: AppleMarkIcon,
  linux: LinuxMarkIcon,
  windows: WindowsMarkIcon,
};

function accessScope(entry: PairedEntry) {
  if (entry.kind === "owner")
    return entry.toggles ? `Limited · ${toggleSummary(entry.toggles)}` : "Full Access";
  return `App only · ${entry.app}`;
}

/** Display the review snapshot without merging distinct grants with the same device name. */
export function AccessReviewGrants({ entries }: { entries: PairedEntry[] }) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          Selected access
        </Text>
        <StatusBadge label={`${entries.length} ${entries.length === 1 ? "grant" : "grants"}`} />
      </View>
      <SettingsCard testID="access-review-grants">
        {entries.map((entry) => {
          const platform = devicePlatformFromLabel(entry.label);
          const Icon = platform ? DEVICE_ICONS[platform] : MonitorSmartphone;
          return (
            <View
              key={entryKey(entry)}
              testID={`access-review-${entryKey(entry)}`}
              style={styles.row}
            >
              <View style={styles.icon} accessible={false}>
                <Icon size={styles.icon.width} color={styles.scope.color} />
              </View>
              <View style={styles.identity}>
                <Text style={styles.name}>{entry.label}</Text>
                <View style={styles.metadata}>
                  <Text style={styles.scope}>{accessScope(entry)}</Text>
                  <Text style={styles.scope}>ID {entry.id.slice(0, 8)}</Text>
                </View>
              </View>
            </View>
          );
        })}
      </SettingsCard>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  heading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
  icon: { width: theme.iconSize.md, paddingTop: theme.spacing[1], flexShrink: 0 },
  identity: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  scope: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  metadata: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: theme.spacing[3],
    rowGap: theme.spacing[1],
  },
}));
