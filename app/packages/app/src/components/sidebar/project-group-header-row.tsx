import { useCallback, useMemo, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { GestureDetector } from "react-native-gesture-handler";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Pencil from "lucide-react-native/icons/pencil";
import Ungroup from "lucide-react-native/icons/ungroup";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { SIDEBAR_LEADING_GAP } from "@/components/sidebar/sidebar-metrics";
import { densityIconBox } from "@/styles/density";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb as platformIsWeb, isNative as platformIsNative } from "@/constants/platform";
import { AdaptiveRenameModal } from "@/components/rename-modal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import { ProjectGroupStatusMark } from "@/components/sidebar/project-leading-visual";
import { getSidebarRowBackdrop } from "@/components/sidebar/sidebar-row-backdrop";
import { useLongPressDragInteraction } from "@/components/sidebar/use-long-press-drag-interaction";
import {
  resolveProjectGroupName,
  useProjectGroups,
  type ProjectGroup,
} from "@/stores/project-groups-store";
import { getStatusBucketLabel } from "@/hooks/sidebar-status-view-model";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";

const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const foregroundColorMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
});

const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedMoreVertical = withUnistyles(MoreVertical);
const ThemedPencil = withUnistyles(Pencil);
const ThemedUngroup = withUnistyles(Ungroup);

const renameLeadingIcon = <ThemedPencil size={14} uniProps={foregroundMutedColorMapping} />;
const ungroupLeadingIcon = <ThemedUngroup size={14} uniProps={foregroundMutedColorMapping} />;

function renderKebabTriggerIcon({ hovered }: { hovered?: boolean }) {
  return (
    <ThemedMoreVertical
      size={14}
      uniProps={hovered ? foregroundColorMapping : foregroundMutedColorMapping}
    />
  );
}

function kebabStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.kebabButton, hovered && styles.kebabButtonHovered];
}

/**
 * A named, collapsible section of projects. The row toggles collapse; rename and
 * ungroup live in its menu so the header keeps the grid rhythm of a project row.
 *
 * Folded, it carries the status of the workspaces inside and is shaded while it holds the open
 * one. The idea follows the folded group heading of the "Project groups" plugin (MIT,
 * https://github.com/topar12/paseo-project-groups); no code is copied from it.
 */
export function ProjectGroupHeaderRow({
  group,
  collapsed,
  status,
  holdsSelection,
  onToggleCollapsed,
  drag,
  isDragging,
  dragHandleProps,
}: {
  group: ProjectGroup;
  collapsed: boolean;
  /** The most urgent state of the workspaces folding hides; null while open. */
  status: SidebarStateBucket | null;
  /** Folding hides the open workspace, so this row stands in for it as the selected one. */
  holdsSelection: boolean;
  onToggleCollapsed(): void;
  drag(): void;
  isDragging: boolean;
  dragHandleProps?: DraggableListDragHandleProps;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const renameGroup = useProjectGroups((state) => state.renameGroup);
  const dissolveGroup = useProjectGroups((state) => state.dissolveGroup);
  const [isHovered, setIsHovered] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const name = resolveProjectGroupName(group);
  const interaction = useLongPressDragInteraction({ drag, menuController: null });
  const {
    role: _dragRole,
    tabIndex: _dragTabIndex,
    "aria-roledescription": _dragRoleDescription,
    ...dragAttributes
  } = dragHandleProps?.attributes ?? {};

  const handlePress = useCallback(() => {
    if (interaction.didLongPressRef.current) {
      interaction.didLongPressRef.current = false;
      return;
    }
    onToggleCollapsed();
  }, [interaction.didLongPressRef, onToggleCollapsed]);

  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);
  const handleOpenRename = useCallback(() => setIsRenameOpen(true), []);
  const handleCloseRename = useCallback(() => setIsRenameOpen(false), []);
  const handleRename = useCallback(
    (value: string) => {
      renameGroup(group.id, value);
    },
    [group.id, renameGroup],
  );
  const handleUngroup = useCallback(() => {
    dissolveGroup(group.id);
  }, [dissolveGroup, group.id]);

  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.row,
      isHovered && styles.rowHovered,
      holdsSelection && styles.rowSelected,
      pressed && styles.rowPressed,
      isDragging && styles.rowDragging,
    ],
    [holdsSelection, isDragging, isHovered],
  );
  const actionsVisible = isHovered || platformIsNative || isCompact;
  const accessibilityState = useMemo(
    () => ({ expanded: !collapsed, selected: holdsSelection }),
    [collapsed, holdsSelection],
  );
  // "done" draws no mark, so it adds nothing to the name either.
  const accessibilityLabel =
    status && status !== "done" ? `${name}, ${getStatusBucketLabel(status, t)}` : name;

  const row = (
    <View
      {...dragAttributes}
      {...dragHandleProps?.listeners}
      ref={dragHandleProps?.setActivatorNodeRef as unknown as Ref<View>}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        aria-selected={holdsSelection}
        onPress={handlePress}
        onPressIn={interaction.handlePressIn}
        onTouchMove={interaction.handleTouchMove}
        onPressOut={interaction.handlePressOut}
        style={rowStyle}
        testID={`sidebar-project-group-${group.id}`}
      >
        <View style={styles.rowLeft}>
          <View style={styles.leadingSlot}>
            {collapsed ? (
              <ThemedChevronRight size={14} uniProps={foregroundMutedColorMapping} />
            ) : (
              <ThemedChevronDown size={14} uniProps={foregroundMutedColorMapping} />
            )}
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>
          <ProjectGroupStatusMark
            statusBucket={status}
            backdrop={getSidebarRowBackdrop({ selected: holdsSelection, isHovered })}
          />
        </View>
        <View
          style={!actionsVisible ? styles.kebabHidden : undefined}
          pointerEvents={actionsVisible ? "auto" : "none"}
        >
          <DropdownMenu compactMode="sheet">
            <DropdownMenuTrigger
              hitSlop={8}
              style={kebabStyle}
              accessibilityRole={platformIsWeb ? undefined : "button"}
              accessibilityLabel={t("sidebar.projectGroups.actions.menu", { name })}
              testID={`sidebar-project-group-menu-${group.id}`}
            >
              {renderKebabTriggerIcon}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              width={220}
              sheetTitle={t("sidebar.projectGroups.actions.menu", { name })}
            >
              <DropdownMenuItem
                leading={renameLeadingIcon}
                onSelect={handleOpenRename}
                testID={`sidebar-project-group-rename-action-${group.id}`}
              >
                {t("sidebar.projectGroups.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem
                leading={ungroupLeadingIcon}
                onSelect={handleUngroup}
                testID={`sidebar-project-group-ungroup-${group.id}`}
              >
                {t("sidebar.projectGroups.ungroup")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </View>
      </Pressable>
      <AdaptiveRenameModal
        visible={isRenameOpen}
        title={t("sidebar.projectGroups.rename")}
        initialValue={name}
        placeholder={name}
        maxLength={60}
        onClose={handleCloseRename}
        onSubmit={handleRename}
        testID={`sidebar-project-group-rename-${group.id}`}
      />
    </View>
  );
  return dragHandleProps?.nativeGesture ? (
    <GestureDetector gesture={dragHandleProps.nativeGesture}>{row}</GestureDetector>
  ) : (
    row
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    minHeight: 36,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    marginBottom: theme.spacing[1],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    userSelect: "none",
  },
  rowHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  rowSelected: {
    backgroundColor: theme.colors.surfaceSidebarSelected,
  },
  rowPressed: {
    backgroundColor: theme.colors.surface2,
  },
  rowDragging: {
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    transform: [{ scale: 1.02 }],
    zIndex: 3,
    ...theme.shadow.md,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: SIDEBAR_LEADING_GAP,
    flex: 1,
    minWidth: 0,
  },
  leadingSlot: {
    width: densityIconBox("md"),
    height: densityIconBox("md"),
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: "400",
    minWidth: 0,
    flexShrink: 1,
  },
  kebabHidden: {
    opacity: 0,
  },
  kebabButton: {
    width: 24,
    height: 24,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  kebabButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
}));
