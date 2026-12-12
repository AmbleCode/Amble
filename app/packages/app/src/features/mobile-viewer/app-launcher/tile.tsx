import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { ProjectIconView, projectIconRadius } from "@/components/project-icon-view";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

export const LAUNCHER_TILE_ICON_SIZE = 64;
const ICON_SIZE = LAUNCHER_TILE_ICON_SIZE;

export function LauncherTilePlaceholder() {
  return (
    <View
      style={styles.tile}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export function LauncherTile({
  name,
  projectViewKey,
  iconDataUri,
  busy,
  disabled,
  onPress,
}: {
  name: string;
  projectViewKey: string;
  iconDataUri: string | null;
  busy: boolean;
  disabled: boolean;
  onPress(): void;
}) {
  const accessibilityState = useMemo(() => ({ disabled, busy }), [disabled, busy]);
  const tileStyle = useMemo(
    () => [styles.tile, disabled && !busy && styles.disabled],
    [disabled, busy],
  );
  const renderIcon = useCallback(
    ({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => (
      <>
        {busy ? (
          <LoadingSpinner color={styles.status.color} />
        ) : (
          <ProjectIconView
            iconDataUri={iconDataUri}
            initial={name.slice(0, 1).toUpperCase()}
            projectViewKey={projectViewKey}
            size={ICON_SIZE}
            textStyle={styles.initial}
          />
        )}
        {/* Paint above opaque app artwork without clipping it or changing the hit area. */}
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.highlight,
            !disabled && !busy && (pressed || hovered) && styles.highlightVisible,
          ]}
          testID={`launcher-highlight-${projectViewKey}`}
        />
      </>
    ),
    [busy, disabled, iconDataUri, name, projectViewKey],
  );
  return (
    <View style={tileStyle} testID={`launcher-tile-${projectViewKey}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${name}`}
        accessibilityState={accessibilityState}
        aria-busy={busy}
        disabled={disabled}
        onPress={onPress}
        style={styles.icon}
        testID={`launcher-icon-${projectViewKey}`}
      >
        {renderIcon}
      </Pressable>
      <Text style={styles.name} numberOfLines={2} ellipsizeMode="tail">
        {name}
      </Text>
      <Text style={styles.status} numberOfLines={1} accessibilityLiveRegion="polite">
        {busy ? "Loading..." : " "}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  tile: {
    flex: 1,
    minWidth: 0,
    padding: theme.spacing[2],
    gap: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  highlight: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1,
    borderRadius: projectIconRadius(ICON_SIZE),
    backgroundColor: theme.colors.interactionHighlight,
    opacity: 0,
  },
  highlightVisible: { opacity: 1 },
  disabled: { opacity: theme.opacity[50] },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: projectIconRadius(ICON_SIZE),
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: theme.fontSize.base * 2 },
  name: {
    width: "100%",
    minHeight: theme.fontSize.base * 1.4 * 2,
    textAlign: "center",
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foreground,
  },
  status: {
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.3,
    height: theme.fontSize.sm * 1.3,
    color: theme.colors.foregroundMuted,
  },
}));
