import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import CheckSquare from "lucide-react-native/icons/square-check-big";
import Monitor from "lucide-react-native/icons/monitor";
import Square from "lucide-react-native/icons/square";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import { resolveHostIcon, type HostAppearance } from "@/hosts/appearance";
import { HostIconGlyph } from "@/hosts/host-icon-glyph";
import type { Theme } from "@/styles/theme";
import type { HostPlatform } from "../discovery-model";

const HOST_PLATFORM_ICON_SIZE = 20;
const mutedHostIconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const ThemedMonitor = withUnistyles(Monitor);
const ThemedCheckSquare = withUnistyles(CheckSquare);
const ThemedSquare = withUnistyles(Square);
const selectedHostIconColor = (theme: Theme) => ({ color: theme.colors.accent });

/** The icon chosen for a saved computer, else its platform mark. */
function ComputerIcon({
  platform,
  appearance,
}: {
  platform: HostPlatform | null;
  appearance: HostAppearance | null;
}) {
  if (appearance?.icon) {
    return (
      <HostIconGlyph
        icon={resolveHostIcon({ appearance, platform })}
        color={appearance.color}
        size={HOST_PLATFORM_ICON_SIZE}
      />
    );
  }
  const Icon = resolveHostPlatformIcon(platform, ThemedMonitor);
  return <Icon size={HOST_PLATFORM_ICON_SIZE} uniProps={mutedHostIconColor} />;
}

/**
 * One recently seen account computer as a compact tile. Without `onToggle` it is
 * a plain read-only tile; with it the whole tile toggles selection, and several
 * tiles may be selected.
 */
export function AccountComputerTile({
  serverId,
  displayName,
  platform,
  appearance = null,
  description,
  selected,
  disabled,
  onToggle,
}: {
  serverId: string;
  displayName: string;
  platform: HostPlatform | null;
  appearance?: HostAppearance | null;
  description: string | null;
  selected: boolean;
  disabled: boolean;
  onToggle?: (serverId: string) => void;
}) {
  const toggle = useCallback(() => onToggle?.(serverId), [onToggle, serverId]);
  const accessibilityState = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  const accessibilityLabel = useMemo(
    () =>
      `${displayName}, ${selected ? "Selected" : "Not selected"}${description ? `, ${description}` : ""}`,
    [description, displayName, selected],
  );
  const contents = (
    <>
      <ComputerIcon platform={platform} appearance={appearance} />
      <Text style={styles.host} numberOfLines={2}>
        {displayName}
      </Text>
      {description ? <Text style={styles.hostDetail}>{description}</Text> : null}
    </>
  );
  if (!onToggle) return <View style={styles.tile}>{contents}</View>;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
      aria-checked={selected}
      disabled={disabled}
      testID={`account-host-${serverId}`}
      onPress={toggle}
      style={[styles.tile, selected && styles.tileSelected]}
    >
      <View style={styles.checkbox} pointerEvents="none" aria-hidden>
        {selected ? (
          <ThemedCheckSquare size={HOST_PLATFORM_ICON_SIZE} uniProps={selectedHostIconColor} />
        ) : (
          <ThemedSquare size={HOST_PLATFORM_ICON_SIZE} uniProps={mutedHostIconColor} />
        )}
      </View>
      {contents}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  tile: {
    // flexBasis starts two tiles per phone row and grows to a compact card on
    // desktop without a fixed column count.
    flexGrow: 1,
    flexBasis: 132,
    minWidth: 116,
    maxWidth: 220,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  tileSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
  checkbox: { position: "absolute", top: theme.spacing[2], right: theme.spacing[2] },
  hostDetail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  host: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
    maxWidth: "100%",
    textAlign: "center",
  },
}));
