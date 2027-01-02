import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Pencil from "lucide-react-native/icons/pencil";
import Trash from "lucide-react-native/icons/trash";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProjectGroupStatusMark } from "@/components/sidebar/project-leading-visual";
import { getSidebarRowBackdrop } from "@/components/sidebar/sidebar-row-backdrop";
import { SIDEBAR_LEADING_GAP } from "@/components/sidebar/sidebar-metrics";
import { densityIconBox } from "@/styles/density";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { getStatusBucketLabel } from "@/hooks/sidebar-status-view-model";
import { useWorkspaceGroups } from "@/stores/workspace-groups-store";
import { useWorkspaceGroupNameRequest } from "@/stores/workspace-groups-store/name-request";
import type { Theme } from "@/styles/theme";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";

const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundColor = (theme: Theme) => ({ color: theme.colors.foreground });
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedMoreVertical = withUnistyles(MoreVertical);
const ThemedPencil = withUnistyles(Pencil);
const ThemedTrash = withUnistyles(Trash);
const renameIcon = <ThemedPencil size={14} uniProps={mutedColor} />;
const deleteIcon = <ThemedTrash size={14} uniProps={mutedColor} />;

function renderMenuIcon({ hovered }: { hovered?: boolean }) {
  return <ThemedMoreVertical size={14} uniProps={hovered ? foregroundColor : mutedColor} />;
}

function menuButtonStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.menuButton, hovered && styles.menuButtonHovered];
}

/** One group's heading inside a project. The row folds it; rename and delete are in its menu. */
export function WorkspaceGroupHeaderRow({
  projectKey,
  groupId,
  name,
  count,
  collapsed,
  status,
  onToggle,
}: {
  projectKey: string;
  groupId: string;
  name: string;
  count: number;
  collapsed: boolean;
  status: SidebarStateBucket | null;
  onToggle: (groupId: string) => void;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const deleteGroup = useWorkspaceGroups((state) => state.deleteGroup);
  const openNameRequest = useWorkspaceGroupNameRequest((state) => state.open);
  const [isHovered, setIsHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);
  const handlePress = useCallback(() => onToggle(groupId), [groupId, onToggle]);
  const handleRename = useCallback(() => {
    openNameRequest({ mode: "rename", projectKey, groupId, name });
  }, [groupId, name, openNameRequest, projectKey]);
  const handleDelete = useCallback(() => {
    deleteGroup(projectKey, groupId);
  }, [deleteGroup, groupId, projectKey]);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.row,
      isHovered && styles.rowHovered,
      pressed && styles.rowHovered,
    ],
    [isHovered],
  );
  const menuVisible = isHovered || isNative || isCompact;
  const accessibilityState = useMemo(() => ({ expanded: !collapsed }), [collapsed]);
  const label = status && status !== "done" ? `${name}, ${getStatusBucketLabel(status, t)}` : name;
  const menuLabel = t("workspaceGroups.menu", { name });

  return (
    <View onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={accessibilityState}
        aria-expanded={!collapsed}
        onPress={handlePress}
        style={rowStyle}
        testID={`sidebar-workspace-group-${groupId}`}
      >
        <View style={styles.left}>
          <View style={styles.leadingSlot}>
            {collapsed ? (
              <ThemedChevronRight size={14} uniProps={mutedColor} />
            ) : (
              <ThemedChevronDown size={14} uniProps={mutedColor} />
            )}
          </View>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.count}>{count}</Text>
          <ProjectGroupStatusMark
            statusBucket={status}
            backdrop={getSidebarRowBackdrop({ selected: false, isHovered })}
          />
        </View>
        <View
          style={menuVisible ? undefined : styles.menuHidden}
          pointerEvents={menuVisible ? "auto" : "none"}
        >
          <DropdownMenu compactMode="sheet">
            <DropdownMenuTrigger
              hitSlop={8}
              style={menuButtonStyle}
              accessibilityRole={isWeb ? undefined : "button"}
              accessibilityLabel={menuLabel}
              testID={`sidebar-workspace-group-menu-${groupId}`}
            >
              {renderMenuIcon}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" width={220} sheetTitle={menuLabel}>
              <DropdownMenuItem
                leading={renameIcon}
                onSelect={handleRename}
                testID={`sidebar-workspace-group-rename-${groupId}`}
              >
                {t("workspaceGroups.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem
                leading={deleteIcon}
                onSelect={handleDelete}
                testID={`sidebar-workspace-group-delete-${groupId}`}
              >
                {t("workspaceGroups.remove")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    minHeight: 32,
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    userSelect: "none",
  },
  rowHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  left: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: SIDEBAR_LEADING_GAP,
  },
  leadingSlot: {
    width: densityIconBox("md"),
    alignItems: "center",
  },
  name: {
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  count: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundExtraMuted,
  },
  menuHidden: {
    opacity: 0,
  },
  menuButton: {
    padding: 2,
    borderRadius: 4,
  },
  menuButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
}));
