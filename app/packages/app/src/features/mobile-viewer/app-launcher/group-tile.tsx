import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { ProjectIconView, projectIconRadius } from "@/components/project-icon-view";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { useGuardedLauncherPress } from "./drag.types";
import { LAUNCHER_TILE_ICON_SIZE } from "./tile";

const MINI_ICON_SIZE = 26;
const MINI_GAP = 3;
const MINI_SLOTS = 4;

function initialFor(name: string): string {
  return name.slice(0, 1).toUpperCase();
}

/**
 * A home-screen folder: two mini project icons per row on the same 64-point
 * footprint as a project tile so grouping never changes the grid rhythm.
 */
export function LauncherGroupTile({
  groupId,
  name,
  members,
  iconDataUriByKey,
  onPress,
}: {
  groupId: string;
  name: string;
  members: readonly SidebarWorkspacePlacement[];
  iconDataUriByKey: ReadonlyMap<string, string | null>;
  onPress(): void;
}) {
  const guardPress = useGuardedLauncherPress();
  const handlePress = useCallback(() => guardPress(onPress)(), [guardPress, onPress]);
  const slots = useMemo(() => members.slice(0, MINI_SLOTS), [members]);
  const rows = useMemo(
    () => [
      [
        { id: "0-0", member: slots[0] },
        { id: "0-1", member: slots[1] },
      ],
      [
        { id: "1-0", member: slots[2] },
        { id: "1-1", member: slots[3] },
      ],
    ],
    [slots],
  );
  return (
    <View style={styles.tile} testID={`launcher-group-${groupId}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open group ${name}`}
        onPress={handlePress}
        style={styles.icon}
        testID={`launcher-group-icon-${groupId}`}
      >
        {({ pressed, hovered }) => (
          <>
            <View style={styles.folder}>
              {rows.map((row) => (
                <View key={row[0].id.slice(0, 1)} style={styles.miniRow}>
                  {row.map(({ id, member }) =>
                    member ? (
                      <ProjectIconView
                        key={id}
                        iconDataUri={
                          (member.projectViewKey
                            ? iconDataUriByKey.get(member.projectViewKey)
                            : null) ?? null
                        }
                        initial={initialFor(member.projectName ?? member.name)}
                        projectViewKey={member.projectViewKey ?? member.workspaceKey}
                        size={MINI_ICON_SIZE}
                        textStyle={styles.miniInitial}
                      />
                    ) : (
                      <View
                        key={id}
                        style={styles.miniSlot}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      />
                    ),
                  )}
                </View>
              ))}
            </View>
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.highlight, (pressed || hovered) && styles.highlightVisible]}
              testID={`launcher-group-highlight-${groupId}`}
            />
          </>
        )}
      </Pressable>
      <Text style={styles.name} numberOfLines={2} ellipsizeMode="tail">
        {name}
      </Text>
      <Text style={styles.status} numberOfLines={1}>
        {" "}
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
  icon: {
    width: LAUNCHER_TILE_ICON_SIZE,
    height: LAUNCHER_TILE_ICON_SIZE,
    borderRadius: projectIconRadius(LAUNCHER_TILE_ICON_SIZE),
    alignItems: "center",
    justifyContent: "center",
  },
  folder: {
    width: LAUNCHER_TILE_ICON_SIZE,
    height: LAUNCHER_TILE_ICON_SIZE,
    borderRadius: projectIconRadius(LAUNCHER_TILE_ICON_SIZE),
    alignItems: "center",
    justifyContent: "center",
    gap: MINI_GAP,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  miniRow: { flexDirection: "row", gap: MINI_GAP, height: MINI_ICON_SIZE },
  miniSlot: { width: MINI_ICON_SIZE, height: MINI_ICON_SIZE },
  miniInitial: { fontSize: theme.fontSize.sm },
  highlight: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1,
    borderRadius: projectIconRadius(LAUNCHER_TILE_ICON_SIZE),
    backgroundColor: theme.colors.interactionHighlight,
    opacity: 0,
  },
  highlightVisible: { opacity: 1 },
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
