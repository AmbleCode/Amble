import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Cloud from "lucide-react-native/icons/cloud";
import Monitor from "lucide-react-native/icons/monitor";
import Server from "lucide-react-native/icons/server";
import { resolveHostIcon, type HostColor } from "@/hosts/appearance";
import { HOST_BADGE_ICON_SIZE } from "@/hosts/host-badge";
import { HostIconGlyph } from "@/hosts/host-icon-glyph";
import { useHosts } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import type { ExecutionLocation } from "./derive";
import { useExecutionLocation } from "./use-execution-location";

export function executionLocationLabels(
  location: ExecutionLocation,
  t: (key: string, options?: Record<string, string>) => string,
): { where: string; full: string } {
  let where: string;
  if (location.kind === "local") where = t("executionLocation.thisComputer");
  else if (location.kind === "cloud")
    where = t("ambleCloud.executionLocation", { name: location.name });
  else where = location.name;
  return { where, full: t("executionLocation.runningOn", { where }) };
}

const mutedColor = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});
const CloudIcon = withUnistyles(Cloud, mutedColor);
const MonitorIcon = withUnistyles(Monitor, mutedColor);
const ServerIcon = withUnistyles(Server, mutedColor);

function iconForLocation(location: ExecutionLocation) {
  if (location.kind === "cloud") return CloudIcon;
  if (location.kind === "local") return MonitorIcon;
  return ServerIcon;
}

/** Presentation only; the location is derived by the caller or `ExecutionLocationBadge`. */
export function ExecutionLocationView({
  location,
  hostIcon,
  hostPlatform,
  hostColor,
}: {
  location: ExecutionLocation;
  /** The host's stored `appearance.icon`. */
  hostIcon?: string;
  hostPlatform?: HostProfile["platform"];
  hostColor?: HostColor;
}) {
  const { t } = useTranslation();
  const { full } = executionLocationLabels(location, t);
  const Icon = iconForLocation(location);
  // A paired computer draws the icon its owner configured, so the label matches the host
  // badge beside it. Amble Cloud and unsaved hosts keep the generic mark.
  const useHostIcon = location.kind !== "cloud" && hostColor !== undefined;
  const glyph = useHostIcon ? (
    <HostIconGlyph
      icon={resolveHostIcon({
        appearance: { color: hostColor, icon: hostIcon, badgeDisplay: null },
        platform: hostPlatform,
      })}
      color={hostColor}
      size={HOST_BADGE_ICON_SIZE}
    />
  ) : (
    <Icon size={HOST_BADGE_ICON_SIZE} />
  );
  return (
    <View
      style={styles.row}
      testID="execution-location"
      accessible
      accessibilityRole="text"
      accessibilityLabel={full}
    >
      {glyph}
      <Text style={styles.text} numberOfLines={1} ellipsizeMode="tail">
        {full}
      </Text>
    </View>
  );
}

/** Shows nothing when the host's location is unknown. */
export function ExecutionLocationBadge({ serverId }: { serverId: string | null | undefined }) {
  const location = useExecutionLocation(serverId);
  const hosts = useHosts();
  const host = hosts.find((entry) => entry.serverId === (serverId?.trim() ?? ""));
  if (!location) return null;
  return (
    <ExecutionLocationView
      key={serverId}
      location={location}
      hostIcon={host?.appearance.icon}
      hostPlatform={host?.platform ?? undefined}
      hostColor={host?.appearance.color}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
    flexShrink: 1,
  },
  text: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
    minWidth: 0,
  },
}));
