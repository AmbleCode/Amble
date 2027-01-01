import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DraggableRenderItemInfo } from "@/components/draggable-list";
import { resolveSidebarGroupVisibility } from "@/components/sidebar/sidebar-group-visibility";
import { SidebarShowMoreLink } from "@/components/sidebar/sidebar-group-link";
import { SidebarScrollAnchor } from "@/components/sidebar/sidebar-scroll-anchor";
import { WorkspaceGroupHeaderRow } from "@/components/sidebar/workspace-group-header-row";
import {
  droppedGroupId,
  useWorkspaceGroups,
  workspaceGroupFoldKey,
} from "@/stores/workspace-groups-store";
import { useSidebarModelStores } from "./model-provider";
import { SidebarDragSequence } from "./sidebar-drag-sequence";
import type { SidebarSectionCallbacks } from "./sidebar-section";
import { SidebarWorkspaceRow } from "./sidebar-workspace-row";
import type { Block, SidebarRowPlacement, WorkspaceGroupSlice } from "./types";

type GroupsBlock = Extract<Block, { kind: "workspaceGroups" }>;

type Item =
  | { kind: "row"; id: string; row: SidebarRowPlacement; grouped: boolean }
  | { kind: "header"; id: string; group: WorkspaceGroupSlice }
  | { kind: "empty"; id: string }
  | { kind: "more"; id: string; expanded: boolean; hiddenCount: number; testID: string };

const NOOP = () => {};
const itemKey = (item: Item) => item.id;

/** The row that stands in for a fold or "Show more" because it is the open one. */
function useOpenHiddenKey(block: GroupsBlock): string | null {
  const stores = useSidebarModelStores();
  const hidden = useMemo(
    () =>
      [block.ungrouped, ...block.groups.map((group) => group.rows)].flatMap((rows) => {
        if (rows.kind === "all") return [];
        return (rows.kind === "collapsed" ? rows.hiddenItems : rows.overflowItems).map(
          (row) => row.key,
        );
      }),
    [block],
  );
  const subscribe = useCallback(
    (listener: () => void) =>
      hidden.length > 0 ? stores.selectionStore.subscribeKeys(hidden, listener) : NOOP,
    [hidden, stores],
  );
  const getSnapshot = useCallback(() => {
    const active = stores.selectionStore.getEffectiveKey();
    return active !== null && hidden.includes(active) ? active : null;
  }, [hidden, stores]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function buildItems(block: GroupsBlock, openKey: string | null): Item[] {
  const items: Item[] = [];
  const addRows = (rows: GroupsBlock["ungrouped"], grouped: boolean) => {
    const shown = resolveSidebarGroupVisibility(rows, openKey);
    for (const row of [...(shown.leading ? [shown.leading] : []), ...shown.items]) {
      items.push({ kind: "row", id: row.key, row, grouped });
    }
    return shown;
  };
  const ungrouped = addRows(block.ungrouped, false);
  if (ungrouped.more) items.push({ kind: "more", id: "more", ...ungrouped.more });
  for (const group of block.groups) {
    items.push({ kind: "header", id: `header:${group.id}`, group });
    addRows(group.rows, true);
    if (!group.collapsed && group.count === 0) {
      items.push({ kind: "empty", id: `empty:${group.id}` });
    }
  }
  return items;
}

/**
 * A project's rows under the user's own groups: ungrouped rows first, then each group. It is one
 * drag list with the headings in it, so where a row is dropped decides its group.
 */
export function WorkspaceGroupsBlock({
  block,
  callbacks,
}: {
  block: GroupsBlock;
  callbacks: SidebarSectionCallbacks;
}) {
  const { t } = useTranslation();
  const {
    onReorderRows,
    onToggleFold,
    onToggleMore,
    onToggleWorkspacePin,
    parentGestureRef,
    dragGestureHostActive,
  } = callbacks;
  const openKey = useOpenHiddenKey(block);
  const items = useMemo(() => buildItems(block, openKey), [block, openKey]);
  // The drag list keeps showing a drop until its data changes. Remounting it puts back a drop
  // that changed nothing, such as a move within one group while the list is sorted by time.
  const [revision, setRevision] = useState(0);

  const handleToggleGroup = useCallback(
    (groupId: string) => onToggleFold({ kind: "group", key: workspaceGroupFoldKey(groupId) }),
    [onToggleFold],
  );
  const handleToggleMore = useCallback(
    () => onToggleMore(block.expandKey),
    [block.expandKey, onToggleMore],
  );

  const handleReorder = useCallback(
    (ids: string[], movedId: string) => {
      const headers = new Map(block.groups.map((group) => [`header:${group.id}`, group.id]));
      const target = droppedGroupId(ids, movedId, headers);
      const store = useWorkspaceGroups.getState();
      const before = store.projects;
      store.moveToGroup(block.projectKey, movedId, target);
      const moved = useWorkspaceGroups.getState().projects !== before;
      if (block.order) {
        const rowIds = new Set(items.filter((item) => item.kind === "row").map(itemKey));
        onReorderRows(
          block.order,
          ids.filter((id) => rowIds.has(id)),
        );
      }
      if (!moved) setRevision((value) => value + 1);
    },
    [block, items, onReorderRows],
  );

  const renderItem = useCallback(
    ({ item, drag, isActive, dragHandleProps }: DraggableRenderItemInfo<Item>) => {
      switch (item.kind) {
        case "row":
          return (
            <View style={item.grouped ? styles.groupedRow : undefined}>
              <SidebarScrollAnchor id={`row:${item.row.key}`}>
                <SidebarWorkspaceRow
                  row={item.row}
                  onToggleWorkspacePin={onToggleWorkspacePin}
                  drag={drag}
                  isDragging={isActive}
                  dragHandleProps={dragHandleProps}
                />
              </SidebarScrollAnchor>
            </View>
          );
        case "header":
          return (
            <WorkspaceGroupHeaderRow
              projectKey={block.projectKey}
              groupId={item.group.id}
              name={item.group.name}
              count={item.group.count}
              collapsed={item.group.collapsed}
              status={item.group.status}
              onToggle={handleToggleGroup}
            />
          );
        case "empty":
          return <Text style={styles.empty}>{t("workspaceGroups.empty")}</Text>;
        case "more":
          return (
            <SidebarShowMoreLink
              expanded={item.expanded}
              hiddenCount={item.hiddenCount}
              onPress={handleToggleMore}
              testID={item.testID}
            />
          );
      }
    },
    [block.projectKey, handleToggleGroup, handleToggleMore, onToggleWorkspacePin, t],
  );

  return (
    <SidebarDragSequence
      key={revision}
      items={items}
      keyExtractor={itemKey}
      renderItem={renderItem}
      onReorderKeys={handleReorder}
      testID={`sidebar-workspace-list-${block.projectKey}`}
      extraData={onToggleWorkspacePin}
      parentGestureRef={parentGestureRef}
      dragGestureHostActive={dragGestureHostActive}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  groupedRow: {
    paddingLeft: theme.spacing[3],
  },
  empty: {
    paddingVertical: theme.spacing[1],
    paddingLeft: theme.spacing[8],
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundExtraMuted,
  },
}));
